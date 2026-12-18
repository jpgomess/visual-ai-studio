"""Smoke tests for backend/train.py: a minimal spec must train end to end.

Skipped when PyTorch is not installed in the interpreter running pytest.
"""

import csv
import json
import subprocess
import sys
from pathlib import Path

import pytest

torch = pytest.importorskip("torch")

BACKEND_DIR = Path(__file__).resolve().parents[1]
TRAIN_PY = BACKEND_DIR / "train.py"


def base_nodes(dataset_data, output_units=2, epochs=2, learning_rate=0.01):
    return [
        {"id": "ds", "data": dataset_data},
        {
            "id": "dense",
            "data": {"kind": "dense", "label": "Dense", "units": 16, "activation": "relu", "dropout": 0},
        },
        {
            "id": "out",
            "data": {"kind": "output", "label": "Output", "units": output_units, "activation": "none"},
        },
        {
            "id": "tr",
            "data": {
                "kind": "trainer",
                "label": "Trainer",
                "optimizer": "adam",
                "learningRate": learning_rate,
                "scheduler": "none",
                "epochs": epochs,
                "batchSize": 16,
                "loss": "cross_entropy",
                "earlyStoppingPatience": 0,
                "device": "cpu",
            },
        },
    ]


def run_training(tmp_path, nodes, edges=None):
    output_dir = tmp_path / "run-out"
    if edges is None:
        edges = [
            {"source": "ds", "target": "dense"},
            {"source": "dense", "target": "out"},
            {"source": "out", "target": "tr"},
        ]
    spec = {
        "projectPath": str(tmp_path),
        "flowRelativePath": "projetos/test/jobs/smoke.train.vai.json",
        "flowName": "smoke",
        "runId": "run-test",
        "outputDir": str(output_dir),
        "nodes": nodes,
        "edges": edges,
        "resolvedModels": {},
    }
    # Mirror electron/main.ts: pipeline.json is written inside the run dir.
    output_dir.mkdir(parents=True, exist_ok=True)
    spec_path = output_dir / "pipeline.json"
    spec_path.write_text(json.dumps(spec), encoding="utf-8")

    proc = subprocess.run(
        [sys.executable, str(TRAIN_PY), "--spec", str(spec_path)],
        capture_output=True,
        text=True,
        timeout=300,
    )
    events = []
    for line in proc.stdout.splitlines():
        line = line.strip()
        if line:
            events.append(json.loads(line))
    return proc, events, output_dir


def assert_trained(proc, events, output_dir):
    assert proc.returncode == 0, f"stderr: {proc.stderr}\nstdout: {proc.stdout}"
    assert [e for e in events if e.get("type") == "error"] == []
    done = [e for e in events if e.get("type") == "done"]
    assert len(done) == 1
    assert (output_dir / "best.pt").exists()
    assert (output_dir / "best.pt").stat().st_size > 0
    assert (output_dir / "last.pt").exists()


def test_synthetic_classification_trains(tmp_path):
    nodes = base_nodes(
        {
            "kind": "dataset",
            "label": "Dataset",
            "sourceType": "synthetic",
            "filePath": "",
            "targetColumn": "target",
            "taskType": "classification",
            "trainSplit": 0.8,
            "imageSize": 64,
            "numFeatures": 4,
            "numClasses": 2,
        }
    )
    proc, events, output_dir = run_training(tmp_path, nodes)
    assert_trained(proc, events, output_dir)


def test_csv_classification_trains(tmp_path):
    csv_path = tmp_path / "data.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(["f1", "f2", "f3", "target"])
        for i in range(60):
            writer.writerow([i % 7, (i * 3) % 11, (i * 5) % 13, "a" if i % 2 else "b"])

    nodes = base_nodes(
        {
            "kind": "dataset",
            "label": "Dataset",
            "sourceType": "csv",
            "filePath": str(csv_path),
            "targetColumn": "target",
            "taskType": "classification",
            "trainSplit": 0.8,
            "imageSize": 64,
            "numFeatures": 3,
            "numClasses": 2,
        }
    )
    proc, events, output_dir = run_training(tmp_path, nodes)
    assert_trained(proc, events, output_dir)


def test_inference_from_checkpoint(tmp_path):
    nodes = base_nodes(
        {
            "kind": "dataset",
            "label": "Dataset",
            "sourceType": "synthetic",
            "filePath": "",
            "targetColumn": "target",
            "taskType": "classification",
            "trainSplit": 0.8,
            "imageSize": 64,
            "numFeatures": 4,
            "numClasses": 2,
        }
    )
    proc, events, output_dir = run_training(tmp_path, nodes)
    assert_trained(proc, events, output_dir)

    infer = subprocess.run(
        [
            sys.executable,
            str(BACKEND_DIR / "infer.py"),
            "--checkpoint",
            str(output_dir / "best.pt"),
            "--input",
            "0,0,0,0\n1,0,0,0",
        ],
        capture_output=True,
        text=True,
        timeout=300,
    )
    assert infer.returncode == 0, f"stderr: {infer.stderr}\nstdout: {infer.stdout}"
    result = json.loads(infer.stdout)
    assert len(result["predictions"]) == 2


def test_iris_fixture_trains(tmp_path):
    """The manual GUI smoke-test fixture must train well above chance (1/3)."""
    iris_csv = BACKEND_DIR.parent / "examples" / "iris-classification" / "iris.csv"
    assert iris_csv.exists()

    nodes = base_nodes(
        {
            "kind": "dataset",
            "label": "Dataset",
            "sourceType": "csv",
            "filePath": str(iris_csv),
            "targetColumn": "species",
            "taskType": "classification",
            "trainSplit": 0.8,
            "imageSize": 64,
            "numFeatures": 4,
            "numClasses": 3,
        },
        output_units=3,
        epochs=30,
        learning_rate=0.01,
    )
    proc, events, output_dir = run_training(tmp_path, nodes)
    assert_trained(proc, events, output_dir)
    done = [e for e in events if e.get("type") == "done"][0]
    assert done["finalAccuracy"] >= 0.85


def test_disabled_node_is_bypassed(tmp_path):
    """enabled=false nodes are removed from training; preds feed successors."""
    nodes = base_nodes(
        {
            "kind": "dataset",
            "label": "Dataset",
            "sourceType": "synthetic",
            "filePath": "",
            "targetColumn": "target",
            "taskType": "classification",
            "trainSplit": 0.8,
            "imageSize": 64,
            "numFeatures": 4,
            "numClasses": 2,
        }
    )
    nodes.insert(
        2,
        {
            "id": "dense-off",
            "data": {
                "kind": "dense",
                "label": "Dense (99)",
                "units": 99,
                "activation": "relu",
                "dropout": 0,
                "enabled": False,
            },
        },
    )
    edges = [
        {"source": "ds", "target": "dense"},
        {"source": "dense", "target": "dense-off"},
        {"source": "dense-off", "target": "out"},
        {"source": "out", "target": "tr"},
    ]
    proc, events, output_dir = run_training(tmp_path, nodes, edges)
    assert_trained(proc, events, output_dir)

    state = torch.load(output_dir / "best.pt", map_location="cpu")
    assert not any("dense_off" in key for key in state)
