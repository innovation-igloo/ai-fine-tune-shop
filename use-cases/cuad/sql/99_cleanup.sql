-- Invoked only after ownership checks and explicit --confirm yes.
-- Drops ALL dataset versions. Preserve desired data/artifacts first.
DROP TABLE IF EXISTS {{namespace}}."CUAD_EXAMPLES";
DROP TABLE IF EXISTS {{namespace}}."CUAD_DOCUMENTS";