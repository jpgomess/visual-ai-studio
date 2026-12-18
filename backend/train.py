import argparse
import csv
import json
import os
import sys
from collections import defaultdict, deque

import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset, random_split


def emit(event: dict) -> None:
    print(json.dumps(event), flush=True)


def topological_sort(nodes: list[dict], edges: list[dict]) -> list[dict]:
    node_map = {n["id"]: n for n in nodes}
    adj = defaultdict(list)
    in_degree = {n["id"]: 0 for n in nodes}

    for edge in edges:
        src, tgt = edge["source"], edge["target"]
        if src in node_map and tgt in node_map:
            adj[src].append(tgt)
            in_degree[tgt] += 1

    queue = deque([nid for nid, deg in in_degree.items() if deg == 0])
    ordered = []
    while queue:
        nid = queue.popleft()
        ordered.append(node_map[nid])
        for nxt in adj[nid]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)

    if len(ordered) != len(nodes):
        raise ValueError("O grafo contém um ciclo. Conecte os nós em uma sequência válida.")
    return ordered


def get_activation(name: str) -> nn.Module | None:
    mapping = {
        "relu": nn.ReLU(),
        "gelu": nn.GELU(),
        "silu": nn.SiLU(),
        "sigmoid": nn.Sigmoid(),
        "tanh": nn.Tanh(),
        "softmax": nn.Softmax(dim=-1),
    }
    return mapping.get(name)


def effective_graph(nodes: list[dict], edges: list[dict]) -> tuple[list[dict], list[dict]]:
    """Graph as executed: nodes with ``enabled: false`` are bypassed.

    Enabled predecessors of a disabled node connect directly to its enabled
    successors (transitively through consecutive disabled nodes), mirroring
    ``src/utils/effectiveGraph.ts`` on the renderer side.
    """
    node_map = {n["id"]: n for n in nodes}
    enabled_ids = {
        n["id"] for n in nodes if n.get("data", {}).get("enabled", True) is not False
    }
    incoming: dict[str, list[str]] = defaultdict(list)
    for e in edges:
        if e["source"] in node_map and e["target"] in node_map:
            incoming[e["target"]].append(e["source"])

    def expand(src: str, visited: set[str]) -> list[str]:
        if src in enabled_ids:
            return [src]
        if src in visited or src not in node_map:
            return []
        visited.add(src)
        result: list[str] = []
        for pred in incoming.get(src, []):
            for expanded in expand(pred, visited):
                if expanded not in result:
                    result.append(expanded)
        return result

    eff_edges: list[dict] = []
    seen: set[tuple[str, str]] = set()
    for e in edges:
        if e["target"] not in enabled_ids or e["source"] not in node_map:
            continue
        for source in expand(e["source"], set()):
            key = (source, e["target"])
            if key not in seen:
                seen.add(key)
                eff_edges.append({"source": source, "target": e["target"]})

    enabled_nodes = [n for n in nodes if n["id"] in enabled_ids]
    return enabled_nodes, eff_edges


class VisualGraphModule(nn.Module):
    def __init__(self, nodes: list[dict], edges: list[dict], resolved_models: dict):
        super().__init__()
        nodes, edges = effective_graph(nodes, edges)
        self.ordered = topological_sort(nodes, edges)
        self.incoming: dict[str, list[str]] = defaultdict(list)
        for e in edges:
            self.incoming[e["target"]].append(e["source"])

        self.modules_map = nn.ModuleDict()
        for n in self.ordered:
            nid = n["id"]
            d = n["data"]
            kind = d["kind"]
            safe_id = nid.replace("-", "_")

            if kind == "dense":
                seq = [nn.LazyLinear(int(d.get("units", 64)))]
                act = get_activation(d.get("activation", "relu"))
                if act:
                    seq.append(act)
                drop = float(d.get("dropout", 0))
                if drop > 0:
                    seq.append(nn.Dropout(drop))
                self.modules_map[safe_id] = nn.Sequential(*seq)

            elif kind == "conv2d":
                seq = [
                    nn.LazyConv2d(
                        out_channels=int(d.get("filters", 16)),
                        kernel_size=int(d.get("kernelSize", 3)),
                        stride=int(d.get("stride", 1)),
                        padding=int(d.get("padding", 1)),
                    )
                ]
                act = get_activation(d.get("activation", "relu"))
                if act:
                    seq.append(act)
                pool = int(d.get("poolSize", 1))
                if pool > 1:
                    seq.append(nn.MaxPool2d(kernel_size=pool))
                self.modules_map[safe_id] = nn.Sequential(*seq)

            elif kind == "batchnorm":
                mode = d.get("mode", "1d")
                self.modules_map[safe_id] = (
                    nn.LazyBatchNorm2d() if mode == "2d" else nn.LazyBatchNorm1d()
                )

            elif kind == "dropout":
                self.modules_map[safe_id] = nn.Dropout(float(d.get("rate", 0.2)))

            elif kind == "flatten":
                self.modules_map[safe_id] = nn.Flatten()

            elif kind == "output":
                seq = [nn.LazyLinear(int(d.get("units", 2)))]
                act = get_activation(d.get("activation", "none"))
                if act:
                    seq.append(act)
                self.modules_map[safe_id] = nn.Sequential(*seq)

            elif kind == "model_ref":
                rel = d.get("modelRelativePath", "")
                if rel not in resolved_models:
                    raise ValueError(f"Modelo referenciado não encontrado: {rel}")
                sub = resolved_models[rel]
                self.modules_map[safe_id] = VisualGraphModule(
                    sub["nodes"], sub["edges"], resolved_models
                )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        tensors: dict[str, torch.Tensor] = {}
        last_tensor = x

        for n in self.ordered:
            nid = n["id"]
            d = n["data"]
            kind = d["kind"]
            safe_id = nid.replace("-", "_")
            preds = self.incoming.get(nid, [])

            if kind in ("input", "dataset", "preprocess"):
                out = tensors[preds[0]] if preds and preds[0] in tensors else x
            elif kind == "trainer":
                continue
            elif kind == "add":
                inputs = [tensors[p] for p in preds if p in tensors]
                out = sum(inputs[1:], inputs[0]) if inputs else last_tensor
            elif kind == "concat":
                inputs = [tensors[p] for p in preds if p in tensors]
                dim = int(d.get("dim", 1))
                out = torch.cat(inputs, dim=dim) if len(inputs) > 1 else (inputs[0] if inputs else last_tensor)
            else:
                inp = tensors[preds[0]] if preds and preds[0] in tensors else last_tensor
                out = self.modules_map[safe_id](inp)

            tensors[nid] = out
            last_tensor = out

        return last_tensor


def load_csv_dataset(file_path: str, target_col: str, task_type: str):
    if not file_path or not os.path.exists(file_path):
        raise FileNotFoundError(f"Arquivo CSV não encontrado: {file_path}")

    with open(file_path, "r", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    if not rows:
        raise ValueError("O arquivo CSV está vazio.")

    headers = list(rows[0].keys())
    if target_col not in headers:
        target_col = headers[-1]

    feature_cols = [h for h in headers if h != target_col]
    x_data = [[float(row[c]) for c in feature_cols] for row in rows]
    y_raw = [row[target_col] for row in rows]

    x_tensor = torch.tensor(x_data, dtype=torch.float32)
    mean = x_tensor.mean(dim=0, keepdim=True)
    std = x_tensor.std(dim=0, keepdim=True).clamp(min=1e-6)
    x_tensor = (x_tensor - mean) / std

    if task_type == "classification":
        classes = sorted(set(y_raw))
        class_to_idx = {c: i for i, c in enumerate(classes)}
        y_tensor = torch.tensor([class_to_idx[y] for y in y_raw], dtype=torch.long)
    else:
        y_tensor = torch.tensor([[float(y)] for y in y_raw], dtype=torch.float32)

    return TensorDataset(x_tensor, y_tensor)


def load_image_dataset(folder_path: str, image_size: int, preprocess_node: dict | None):
    from torchvision import datasets, transforms

    if not folder_path or not os.path.isdir(folder_path):
        raise FileNotFoundError(f"Pasta de imagens não encontrada: {folder_path}")

    tfms = [transforms.Resize((image_size, image_size))]
    if preprocess_node:
        if preprocess_node.get("randomFlip"):
            tfms.append(transforms.RandomHorizontalFlip())
        rot = int(preprocess_node.get("randomRotation", 0))
        if rot > 0:
            tfms.append(transforms.RandomRotation(rot))
    tfms.append(transforms.ToTensor())
    if not preprocess_node or preprocess_node.get("normalize", True):
        tfms.append(transforms.Normalize((0.5, 0.5, 0.5), (0.5, 0.5, 0.5)))

    return datasets.ImageFolder(folder_path, transform=transforms.Compose(tfms))


def load_synthetic_dataset(dataset_node: dict, is_image: bool):
    num_samples = 400
    task_type = dataset_node.get("taskType", "classification")
    num_features = int(dataset_node.get("numFeatures", 8))
    num_classes = int(dataset_node.get("numClasses", 2))
    img_size = int(dataset_node.get("imageSize", 64))

    if is_image:
        x = torch.randn(num_samples, 3, img_size, img_size)
        y = torch.randint(0, max(2, num_classes), (num_samples,), dtype=torch.long)
    elif task_type == "classification":
        x = torch.randn(num_samples, num_features)
        y = ((x[:, 0] + x[:, 1]) > 0).long()
    else:
        x = torch.randn(num_samples, num_features)
        y = (2.0 * x[:, 0] - 1.5 * x[:, 1] + 0.5).unsqueeze(1)
    return TensorDataset(x, y)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--spec", required=True)
    args = parser.parse_args()

    with open(args.spec, "r", encoding="utf-8") as f:
        spec = json.load(f)

    nodes, edges = effective_graph(spec["nodes"], spec["edges"])
    resolved_models = spec.get("resolvedModels", {})

    dataset_node = next((n["data"] for n in nodes if n["data"]["kind"] == "dataset"), None)
    trainer_node = next((n["data"] for n in nodes if n["data"]["kind"] == "trainer"), None)
    preprocess_node = next((n["data"] for n in nodes if n["data"]["kind"] == "preprocess"), None)

    if not dataset_node:
        raise ValueError("O pipeline precisa de um nó de Dataset.")
    if not trainer_node:
        raise ValueError("O pipeline precisa de um nó de Trainer.")

    has_conv = any(n["data"]["kind"] == "conv2d" for n in nodes) or any(
        any(mn["data"]["kind"] == "conv2d" for mn in effective_graph(m["nodes"], m["edges"])[0])
        for m in resolved_models.values()
    )

    source_type = dataset_node.get("sourceType", "synthetic")
    task_type = dataset_node.get("taskType", "classification")

    emit({"type": "log", "message": f"Carregando dataset ({source_type})..."})
    if source_type == "csv":
        full_dataset = load_csv_dataset(
            dataset_node.get("filePath", ""),
            dataset_node.get("targetColumn", "target"),
            task_type,
        )
    elif source_type == "images":
        full_dataset = load_image_dataset(
            dataset_node.get("filePath", ""),
            int(dataset_node.get("imageSize", 64)),
            preprocess_node,
        )
    else:
        full_dataset = load_synthetic_dataset(dataset_node, has_conv)

    train_ratio = float(dataset_node.get("trainSplit", 0.8))
    train_size = max(1, int(len(full_dataset) * train_ratio))
    val_size = max(1, len(full_dataset) - train_size)
    if train_size + val_size > len(full_dataset):
        train_size = len(full_dataset) - val_size

    train_ds, val_ds = random_split(full_dataset, [train_size, val_size])
    batch_size = int(trainer_node.get("batchSize", 32))
    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True)
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False)

    req_device = trainer_node.get("device", "auto")
    if req_device == "cuda" and torch.cuda.is_available():
        device = torch.device("cuda")
    elif req_device == "cpu":
        device = torch.device("cpu")
    else:
        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    model = VisualGraphModule(nodes, edges, resolved_models).to(device)
    sample_x, _ = next(iter(train_loader))
    with torch.no_grad():
        _ = model(sample_x.to(device))

    lr = float(trainer_node.get("learningRate", 0.001))
    opt_name = trainer_node.get("optimizer", "adam")
    if opt_name == "adamw":
        optimizer = torch.optim.AdamW(model.parameters(), lr=lr)
    elif opt_name == "sgd":
        optimizer = torch.optim.SGD(model.parameters(), lr=lr)
    else:
        optimizer = torch.optim.Adam(model.parameters(), lr=lr)

    epochs = int(trainer_node.get("epochs", 15))
    sched_name = trainer_node.get("scheduler", "none")
    scheduler = None
    if sched_name == "cosine":
        scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(1, epochs))
    elif sched_name == "step":
        scheduler = torch.optim.lr_scheduler.StepLR(optimizer, step_size=max(1, epochs // 3), gamma=0.5)

    loss_name = trainer_node.get("loss", "cross_entropy")
    criterion = nn.CrossEntropyLoss() if loss_name == "cross_entropy" else nn.MSELoss()
    patience = int(trainer_node.get("earlyStoppingPatience", 0))

    os.makedirs(spec["outputDir"], exist_ok=True)
    best_path = os.path.join(spec["outputDir"], "best.pt")
    last_path = os.path.join(spec["outputDir"], "last.pt")

    best_val_loss = float("inf")
    no_improve = 0
    final_loss = 0.0
    final_acc = 0.0

    emit({"type": "log", "message": f"Treinando em {device} por {epochs} épocas..."})

    for epoch in range(1, epochs + 1):
        model.train()
        total_loss = 0.0
        correct = 0
        total = 0

        for bx, by in train_loader:
            bx, by = bx.to(device), by.to(device)
            optimizer.zero_grad()
            out = model(bx)
            loss = criterion(out, by)
            loss.backward()
            optimizer.step()

            total_loss += loss.item() * bx.size(0)
            if task_type == "classification" and out.ndim == 2:
                correct += (out.argmax(dim=1) == by).sum().item()
            total += bx.size(0)

        if scheduler:
            scheduler.step()

        train_loss = total_loss / max(1, total)
        train_acc = (correct / max(1, total)) if task_type == "classification" else max(0.0, 1.0 - train_loss)

        model.eval()
        val_loss_sum = 0.0
        val_correct = 0
        val_total = 0
        with torch.no_grad():
            for bx, by in val_loader:
                bx, by = bx.to(device), by.to(device)
                out = model(bx)
                loss = criterion(out, by)
                val_loss_sum += loss.item() * bx.size(0)
                if task_type == "classification" and out.ndim == 2:
                    val_correct += (out.argmax(dim=1) == by).sum().item()
                val_total += bx.size(0)

        val_loss = val_loss_sum / max(1, val_total)
        val_acc = (val_correct / max(1, val_total)) if task_type == "classification" else max(0.0, 1.0 - val_loss)
        final_loss = val_loss
        final_acc = val_acc

        if val_loss < best_val_loss:
            best_val_loss = val_loss
            no_improve = 0
            torch.save(model.state_dict(), best_path)
        else:
            no_improve += 1

        emit({
            "type": "epoch",
            "epoch": epoch,
            "totalEpochs": epochs,
            "loss": round(train_loss, 4),
            "accuracy": round(train_acc, 4),
            "valLoss": round(val_loss, 4),
            "valAccuracy": round(val_acc, 4),
        })

        if patience > 0 and no_improve >= patience:
            emit({"type": "log", "message": f"Early stopping acionado na época {epoch}."})
            break

    torch.save(model.state_dict(), last_path)
    emit({
        "type": "done",
        "bestCheckpointPath": best_path,
        "lastCheckpointPath": last_path,
        "finalLoss": round(final_loss, 4),
        "finalAccuracy": round(final_acc, 4),
    })


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        emit({"type": "error", "message": str(exc)})
        sys.exit(1)
