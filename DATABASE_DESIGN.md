# DATABASE DESIGN — MandiMitra

## Core Master Tables
- `states` (`id`, `name`, `normalized_name`, `is_ut`)
- `districts` (`id`, `state_id` FK, `name`, `normalized_name`)
- `mandis` (`id`, `state_id` FK, `district_id` FK, `name`, `normalized_name`, `latitude`, `longitude`, `is_active`)
- `commodities` (`id`, `name`, `normalized_name`, `commodity_group`, `is_active`)
- `commodity_varieties` (`id`, `commodity_id` FK, `name`, `normalized_name`)
- `data_sources` (`id`, `code`, `name`, `organization`, `source_url`, `license_name`, `is_official`, `is_active`, `last_sync_at`, `last_success_at`)

## Controlled Dataset Import Tables (New)
- `import_batches`:
  - `id` (UUID PK), `source_id` (FK `data_sources.id`), `source_name`, `file_name`, `file_type` (`csv`|`zip`), `file_size_bytes`
  - `column_mapping` (JSON), `status` (`processing`|`completed`|`completed_with_errors`|`failed`)
  - `total_rows`, `valid_rows`, `inserted_rows`, `updated_rows`, `duplicate_rows`, `rejected_rows`, `flagged_rows`
  - `summary` (JSON), `uploaded_by` (FK `users.id`), `created_at`, `completed_at`
- `raw_import_records`:
  - `id` (PK), `batch_id` (FK `import_batches.id` CASCADE), `row_number`, `raw_payload` (JSON)
  - `validation_status` (`valid`|`duplicate`|`rejected`|`flagged`), `validation_errors` (JSON)
  - `normalized_price_id` (FK `mandi_prices.id` SET NULL), `created_at`

## Market Price & Arrival Tables
- `mandi_prices`:
  - `id`, `mandi_id`, `commodity_id`, `state_id`, `district_id`, `variety`, `grade`, `market_date`
  - `min_price`, `max_price`, `modal_price`, `price_unit`, `arrival_qty`, `arrival_unit`
  - `source_id`, `source_record_id`, `import_batch_id` (FK `import_batches.id` SET NULL), `validation_flags` (JSON)
  - `record_type`, `is_original`, `review_status`, `observed_at`, `last_updated_at`
  - Unique constraint `uq_mandi_price_observation` on `(mandi_id, commodity_id, variety, grade, market_date, source_id, record_type)`
  - Indexes on `market_date`, `(state_id, commodity_id, market_date)`, `(mandi_id, commodity_id, market_date)`, `(commodity_id, modal_price)`
- `price_history`: Historical daily observations keyed by `(source_id, source_record_key)`
- `market_arrivals`: Arrival quantities keyed by `source_record_key`

## Farmer & Alert Tables
- `users`, `user_profiles`, `roles`, `permissions`, `role_permissions`, `password_reset_tokens`
- `farmer_favorites` (`user_id`, `entity_type` `commodity`|`mandi`, `entity_id`)
- `saved_comparisons` (`id`, `user_id`, `title`, `commodity_id`, `mandi_ids` JSON, `notes`, `created_at`)
- `selling_estimates` (`id`, `user_id`, `commodity_id`, `mandi_id`, `quantity_entered`, `unit_entered`, `quantity_quintals`, `expected_price_per_quintal`, `transport_cost`, `handling_cost`, `other_cost`, `gross_value`, `estimated_net_realization`, `created_at`)
- `price_alerts` (`id`, `user_id`, `commodity_id`, `state_id`, `district_id`, `mandi_id`, `alert_type` `target_price`|`pct_increase`|`pct_decrease`|`new_record`, `condition`, `target_price`, `threshold_pct`, `reference_price`, `is_active`, `last_triggered_at`)
- `notifications` (`id`, `user_id`, `price_alert_id`, `mandi_price_id`, `title`, `message`, `data` JSON, `is_read`, `created_at`)

## Governance & Audit Tables
- `administrative_actions`, `price_corrections`, `anomaly_alerts`, `reports`, `synchronization_logs`
