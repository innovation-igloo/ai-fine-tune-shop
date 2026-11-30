"""
One-time model prep: put a pinned base model on the stage so jobs never call Hugging Face.

Table of contents
1. Download, upload, keep the tokenizer files locally

=== 1. Download, upload, keep the tokenizer files locally ===
Run from the project folder, once per model:
    SNOWFLAKE_CONNECTION_NAME=<your-connection> custom-training/.venv/bin/python custom-training/stage_model.py qwen3-4b-instruct-2507
Weights and tokenizer go to the stage at @FINE_TUNE_SHOP.CUSTOM_TRAINING.CUSTOM_TRAINING_STAGE/models/<model>/<revision[:8]>.
Tokenizer files (no weights) also go to custom-training/tokenizers/<model>/ for the notebook's local checks.
Safe to rerun: files already on the stage are left as they are.
"""
import logging
import os
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "jobs"))
from train import MODELS  # noqa: E402

LOGGER = logging.getLogger(__name__)
STAGE = "@FINE_TUNE_SHOP.CUSTOM_TRAINING.CUSTOM_TRAINING_STAGE"
TOKENIZER_FILES = ("tokenizer.json", "tokenizer_config.json", "vocab.json", "merges.txt", "LICENSE")


def model_stage(model):
    return f"{STAGE}/models/{model}/{MODELS[model][1][:8]}"


def main(model):
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    from huggingface_hub import snapshot_download
    from snowflake.snowpark import Session
    name, revision = MODELS[model]
    with tempfile.TemporaryDirectory(prefix="model-") as scratch:
        source = Path(snapshot_download(name, revision=revision, local_dir=Path(scratch) / "model",
                                        allow_patterns=["*.json", "*.safetensors", "*.txt", "LICENSE"]))
        tokenizer = ROOT / "tokenizers" / model
        tokenizer.mkdir(parents=True, exist_ok=True)
        for file in TOKENIZER_FILES:
            if (source / file).exists():
                shutil.copy(source / file, tokenizer / file)
        session = Session.builder.config("connection_name", os.environ.get("SNOWFLAKE_CONNECTION_NAME", "default")).create()
        for path in sorted(item for item in source.iterdir() if item.is_file()):
            result = session.file.put(str(path), model_stage(model), auto_compress=False, overwrite=False)[0]
            LOGGER.info("%s %s", path.name, result.status)
    LOGGER.info("Model on stage at %s; tokenizer files in %s", model_stage(model), tokenizer)


if __name__ == "__main__":
    main(sys.argv[1])
