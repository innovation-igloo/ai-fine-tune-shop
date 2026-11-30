-- Run once: snow sql --connection <your-connection> -f custom-training/sql/00_setup.sql
-- Everything Custom Training needs: schema, stage, one GPU pool, internet access for PyPI.
-- Safe to rerun. Change names together with the notebook's project settings.
USE ROLE SYSADMIN;
CREATE DATABASE IF NOT EXISTS FINE_TUNE_SHOP;
CREATE SCHEMA IF NOT EXISTS FINE_TUNE_SHOP.CUSTOM_TRAINING;

-- Base models, job code, training data, trained adapters and answers.
CREATE STAGE IF NOT EXISTS FINE_TUNE_SHOP.CUSTOM_TRAINING.CUSTOM_TRAINING_STAGE
  ENCRYPTION = (TYPE = 'SNOWFLAKE_SSE');

-- One A10G (24 GB). Billed only while a job runs plus the 5 minute idle wait.
CREATE COMPUTE POOL IF NOT EXISTS FINE_TUNE_SHOP_GPU
  MIN_NODES = 1 MAX_NODES = 1
  INSTANCE_FAMILY = GPU_NV_S
  AUTO_RESUME = TRUE
  INITIALLY_SUSPENDED = TRUE
  AUTO_SUSPEND_SECS = 300
  COMMENT = 'fine-tune-shop Custom Training';

-- PyPI only, for the job's pinned packages. Base models are staged, so jobs never
-- call Hugging Face. Integrations need ACCOUNTADMIN.
USE ROLE ACCOUNTADMIN;
CREATE EXTERNAL ACCESS INTEGRATION IF NOT EXISTS FINE_TUNE_SHOP_PYPI_EAI
  ALLOWED_NETWORK_RULES = (SNOWFLAKE.EXTERNAL_ACCESS.PYPI_RULE)
  ENABLED = TRUE
  COMMENT = 'fine-tune-shop Custom Training: PyPI';
GRANT USAGE ON INTEGRATION FINE_TUNE_SHOP_PYPI_EAI TO ROLE SYSADMIN;
USE ROLE SYSADMIN;
