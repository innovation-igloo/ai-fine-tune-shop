.DEFAULT_GOAL := help
SHELL := /bin/sh
ROOT := $(dir $(abspath $(lastword $(MAKEFILE_LIST))))
UV := uv
RUN := $(UV) run --frozen --project "$(ROOT)"
PYTHON ?= $(ROOT).venv/bin/python
PREPARED_DIR ?= $(ROOT)data/prepared
SPLIT ?= validation
MAX_TOKENS ?= 512

.PHONY: help env prepare validate setup load score judge test cleanup train status

help:
	@printf '%s\n' \
	  'CUAD commands (make -C use-cases/cuad <target>):' \
	  '  env       Create/sync .venv from uv.lock' \
	  '  prepare   Download pinned public source and prepare locally' \
	  '  validate  Check prepared data, answers, fingerprints, and splits' \
	  '  test      Run offline unit tests' \
	  '  setup     Create owned tables in configured Snowflake namespace' \
	  '  load      Load already-prepared data (no automatic setup/training)' \
	  '  score     Exact only: PREDICTIONS=/absolute/file.jsonl OUTPUT_DIR=/separate/dir SPLIT=validation|test' \
	  '  judge     Offline plan: same inputs as score; full split <=100, no files/calls' \
	  '            Explicit calls: EXECUTE=yes MODEL=<chosen-model> MAX_TOKENS=512 (<=1024), fresh OUTPUT_DIR' \
	  '  cleanup   Drop owned tables, all versions: CONFIRM=yes' \
	  '  train/status  Use a backend training notebook; these use-case wrappers intentionally fail'

env:
	$(UV) sync --frozen --project "$(ROOT)" --python 3.11

prepare:
	$(RUN) python "$(ROOT)load_data.py" prepare

validate:
	$(RUN) python "$(ROOT)load_data.py" validate

test:
	PYTHONDONTWRITEBYTECODE=1 "$(PYTHON)" -m pytest -p no:cacheprovider "$(ROOT)tests"

setup:
	$(RUN) python "$(ROOT)snowflake_data.py" setup

load:
	$(RUN) python "$(ROOT)load_data.py" load

score:
	@test -n "$$PREDICTIONS" || { printf '%s\n' 'Set PREDICTIONS to a JSONL file path.' >&2; exit 2; }
	@test -n "$$OUTPUT_DIR" || { printf '%s\n' 'Set separate exact OUTPUT_DIR explicitly.' >&2; exit 2; }
	"$(PYTHON)" "$(ROOT)score.py" --prepared-dir "$(PREPARED_DIR)" --predictions "$$PREDICTIONS" --split "$(SPLIT)" --output-dir "$$OUTPUT_DIR"

judge:
	@test -n "$$PREDICTIONS" -a -n "$$OUTPUT_DIR" || { printf '%s\n' 'Set PREDICTIONS and a separate fresh OUTPUT_DIR.' >&2; exit 2; }
	@test -z "$$EXECUTE" -o "$$EXECUTE" = no -o "$$EXECUTE" = yes || { printf '%s\n' 'EXECUTE must be yes or no (default: offline).' >&2; exit 2; }
	@if [ "$$EXECUTE" = yes ]; then test -n "$$MODEL" || { printf '%s\n' 'Set MODEL explicitly for execution; none is selected.' >&2; exit 2; }; fi
	"$(PYTHON)" "$(ROOT)judge.py" --prepared-dir "$(PREPARED_DIR)" --predictions "$$PREDICTIONS" --split "$(SPLIT)" --output-dir "$$OUTPUT_DIR" --max-tokens "$(MAX_TOKENS)" \
	  $(if $(MODEL),--model "$$MODEL",) $(if $(filter yes,$(EXECUTE)),--execute,)

cleanup:
	@test "$$CONFIRM" = yes || { printf '%s\n' 'Cleanup drops all versions. Set CONFIRM=yes explicitly.' >&2; exit 2; }
	$(RUN) python "$(ROOT)snowflake_data.py" cleanup --confirm yes

train status:
	@printf '%s\n' 'Use cortex-training/notebooks/01_train_evaluate.ipynb or custom-training/notebooks/01_train_evaluate.ipynb. No job was submitted.' >&2
	@exit 2

# Export only command inputs, never credential values.
export PREDICTIONS OUTPUT_DIR CONFIRM EXECUTE MODEL