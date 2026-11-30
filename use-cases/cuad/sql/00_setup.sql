-- Rendered by snowflake_data.py into an explicitly configured existing namespace.
-- No database/schema/warehouse/pool creation or destructive replacement.
CREATE TABLE IF NOT EXISTS {{namespace}}."CUAD_DOCUMENTS" (
    DATASET_FINGERPRINT VARCHAR NOT NULL,
    DOCUMENT_ID VARCHAR NOT NULL,
    SPLIT VARCHAR NOT NULL,
    RECORD VARIANT NOT NULL
) COMMENT = 'fine-tune-shop/cuad/v1';

CREATE TABLE IF NOT EXISTS {{namespace}}."CUAD_EXAMPLES" (
    DATASET_FINGERPRINT VARCHAR NOT NULL,
    EXAMPLE_ID VARCHAR NOT NULL,
    DOCUMENT_ID VARCHAR NOT NULL,
    SPLIT VARCHAR NOT NULL,
    CATEGORY VARCHAR NOT NULL,
    PROMPT VARCHAR NOT NULL,
    COMPLETION VARCHAR NOT NULL,
    RECORD VARIANT NOT NULL
) COMMENT = 'fine-tune-shop/cuad/v1';