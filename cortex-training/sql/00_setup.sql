-- Run once: snow sql --connection <your-connection> -f cortex-training/sql/00_setup.sql
-- Namespace only: no tables, warehouse, compute pool, grants, or training jobs.
-- Change these two names together with DATABASE/SCHEMA in the notebook if needed.
CREATE DATABASE IF NOT EXISTS FINE_TUNE_SHOP;
CREATE SCHEMA IF NOT EXISTS FINE_TUNE_SHOP.CORTEX_TRAINING;
