.DEFAULT_GOAL := help
ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
PYTHON ?= $(ROOT)/.venv/bin/python

.PHONY: help env test
help:
	@printf '%s\n' 'Cortex Training: direct train/predict Python functions' '  env   create .venv (SDK, tokenizer tools, notebook kernel)' '  test  offline fake SDK/tokenizer checks (override PYTHON)'
env:
	uv sync --frozen --project "$(ROOT)" --python 3.11 --extra runtime --extra notebook
test:
	PYTHONDONTWRITEBYTECODE=1 "$(PYTHON)" -m pytest -q -W error -p no:cacheprovider -c "$(ROOT)/pyproject.toml" "$(ROOT)/tests"
