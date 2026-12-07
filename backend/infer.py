import argparse
import json
import os
import sys
import torch
from train import VisualGraphModule


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--checkpoint", required=True)
    parser.add_argument("--input", required=True)
    args = parser.parse_args()

    run_dir = os.path.dirname(args.checkpoint)
    spec_path = os.path.join(run_dir, "pipeline.json")
    if not os.path.exists(spec_path):
        raise FileNotFoundError("Spec do pipeline não encontrado para este checkpoint.")

    with open(spec_path, "r", encoding="utf-8") as f:
        spec = json.load(f)

    model = VisualGraphModule(spec["nodes"], spec["edges"], spec.get("resolvedModels", {}))
    rows = []
    for line in args.input.strip().splitlines():
        line = line.strip()
        if not line:
            continue
        rows.append([float(v.strip()) for v in line.split(",")])

    x = torch.tensor(rows, dtype=torch.float32)
    with torch.no_grad():
        _ = model(x)
    model.load_state_dict(torch.load(args.checkpoint, map_location="cpu"))
    model.eval()

    with torch.no_grad():
        out = model(x)
        probs = torch.softmax(out, dim=-1) if out.ndim == 2 and out.shape[1] > 1 else out

    predictions = []
    for i in range(out.shape[0]):
        if out.ndim == 2 and out.shape[1] > 1:
            cls_idx = int(probs[i].argmax().item())
            conf = float(probs[i][cls_idx].item())
            predictions.append({"index": i, "predicted": f"Classe {cls_idx}", "confidence": round(conf, 4)})
        else:
            predictions.append({"index": i, "predicted": round(float(out[i].item()), 4)})

    print(json.dumps({"predictions": predictions, "message": "Inferência PyTorch concluída."}))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"predictions": [], "message": str(exc)}))
        sys.exit(1)
