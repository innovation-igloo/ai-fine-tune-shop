.DEFAULT_GOAL := help
ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
PYTHON ?= $(ROOT)/.venv/bin/python

.PHONY: help test env
help:
	@printf '%s\n' 'env: create .venv (SDK, notebook kernel, tokenizer tools)' 'test: offline checks with .venv (override PYTHON)' 'Trials run from notebooks/01_train_evaluate.ipynb.'
env:
	uv sync --frozen --project "$(ROOT)" --extra snowflake --extra notebook
test:
	HF_HUB_OFFLINE=1 "$(PYTHON)" -m pytest -c "$(ROOT)/pyproject.toml" "$(ROOT)/tests" -p no:cacheprovider -W error
