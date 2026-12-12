# SmartGrid AI — System Architecture & Database Design

## Database Tables (11 Relational Entities)
1. **users**: `id`, `user_code`, `full_name`, `email`, `password_hash`, `role` (`admin`/`officer`/`consumer`), `is_active`, timestamps.
2. **consumers**: `id`, `consumer_id`, `user_id` (FK -> `users.id`), `full_name`, `email`, `phone`, `address`, `meter_number`, `connection_type`, `sanctioned_load`, `registration_date`, `status`.
3. **officers**: `id`, `officer_id`, `user_id` (FK -> `users.id`), `full_name`, `email`, `phone`, `zone`, `designation`.
4. **meter_readings**: `id`, `consumer_db_id` (FK -> `consumers.id`), `meter_number`, `previous_reading`, `current_reading`, `units_consumed`, `previous_month_units`, `reading_date`, `billing_amount`, `meter_event_flag`, `source`. Unique constraint on `(consumer_db_id, reading_date)`.
5. **bills**: `id`, `bill_number`, `consumer_db_id` (FK), `reading_id` (FK), `billing_month`, `units_consumed`, `rate_per_unit`, `fixed_charge`, `tax_amount`, `total_amount`, `due_date`, `payment_status`, `is_demo_billing`.
6. **detection_results**: `id`, `consumer_db_id` (FK), `reading_id` (FK), `model_used`, `prediction`, `risk_level`, `anomaly_score`, `contributing_indicators`, `dataset_source`, `is_experimental_alert`, `detection_date`.
7. **investigations**: `id`, `case_number`, `detection_id` (FK), `consumer_db_id` (FK), `officer_db_id` (FK), `status`, `priority`, `notes`, `inspection_report`, `evidence_file`.
8. **complaints**: `id`, `ticket_number`, `consumer_db_id` (FK), `assigned_officer_id` (FK), `category`, `subject`, `description`, `status`, `admin_response`.
9. **notifications**: `id`, `user_id` (FK), `title`, `message`, `category`, `is_read`.
10. **dataset_imports**: `id`, `filename`, `dataset_type`, `total_rows`, `valid_rows`, `duplicates_removed`, `missing_values_handled`, `source_notes`, `uploaded_by`.
11. **activity_logs**: `id`, `user_id` (FK), `actor_name`, `action`, `details`, `ip_address`.
