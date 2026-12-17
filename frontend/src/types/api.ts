export type LanguageCode =
  | "en"
  | "te"
  | "hi"
  | "ta"
  | "kn"
  | "ml"
  | "mr"
  | "bn"
  | "gu"
  | "pa"
  | "or";

export type UserRole =
  | "public_user"
  | "farmer"
  | "mandi_officer"
  | "district_officer"
  | "state_admin"
  | "central_admin"
  | "super_admin";

export interface UserProfileData {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  permissions: string[];
  preferred_language: LanguageCode;
  state_id: number | null;
  state_name: string | null;
  district_id: number | null;
  district_name: string | null;
  mandi_id: number | null;
  mandi_name: string | null;
  village: string | null;
  notification_preferences: { in_app: boolean; email: boolean };
  is_active: boolean;
  last_login_at: string | null;
  favorite_commodity_ids?: number[];
  favorite_mandi_ids?: number[];
  favorites?: FavoriteItem[];
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: UserProfileData;
}

export interface StateItem {
  id: number;
  name: string;
  is_ut: boolean;
  districts_count: number;
  mandis_count: number;
  reporting_mandis_latest: number;
}

export interface DistrictItem {
  id: number;
  name: string;
  state_id: number;
  mandis_count: number;
}

export interface MandiItem {
  id: number;
  name: string;
  state_id: number;
  state_name: string | null;
  district_id: number;
  district_name: string | null;
  latitude: number | null;
  longitude: number | null;
  has_coordinates: boolean;
  geocode_source: string | null;
  geocode_label: string | null;
  is_active: boolean;
  distance_km?: number;
  latest_prices?: MandiMiniPrice[];
  external_directions_url?: string;
}

export interface MandiMiniPrice {
  commodity_id: number;
  commodity_name: string;
  min_price: number | null;
  max_price: number | null;
  modal_price: number | null;
  market_date: string;
  variety: string;
  price_unit: string;
  source_code: string;
  record_type: string;
}

export interface CommodityItem {
  id: number;
  name: string;
  commodity_group: string | null;
  has_latest_report: boolean;
  latest: {
    records_latest: number;
    mandis_latest: number;
    avg_min_price: number | null;
    avg_max_price: number | null;
    avg_modal_price: number | null;
  } | null;
}

export interface PriceRecord {
  id: number;
  state_id: number;
  state_name: string;
  district_id: number;
  district_name: string;
  mandi_id: number;
  mandi_name: string;
  commodity_id: number;
  commodity_name: string;
  variety: string;
  grade: string;
  min_price: number | null;
  max_price: number | null;
  modal_price: number | null;
  price_unit: string;
  arrival_qty: number | null;
  arrival_unit: string | null;
  market_date: string;
  source_code: string;
  source_name: string;
  is_official: boolean;
  record_type: string;
  is_original: boolean;
  review_status: string;
  observed_at: string | null;
  last_updated_at: string | null;
}

export interface PriceListResponse {
  items: PriceRecord[];
  total: number;
  limit: number;
  offset: number;
  as_of_date: string | null;
  data_notice: string;
}

export interface CompareMandiRow {
  mandi_id: number;
  mandi_name: string;
  state_id: number;
  state_name: string;
  district_id: number;
  district_name: string;
  variety: string;
  grade: string;
  min_price: number | null;
  max_price: number | null;
  modal_price: number | null;
  price_unit: string;
  market_date: string;
  age_days: number;
  freshness: string;
  source_code: string;
  source_name: string;
  record_type: string;
  distance_km: number | null;
  price_diff_from_best: number | null;
  price_diff_from_avg: number | null;
  latitude: number | null;
  longitude: number | null;
  external_directions_url: string | null;
}

export interface CompareResponse {
  commodity_id: number;
  commodity_name: string;
  as_of_date: string | null;
  best_modal_price: number | null;
  average_modal_price: number | null;
  items: CompareMandiRow[];
  total: number;
  disclaimer: string;
}

export interface PriceHistoryPoint {
  market_date: string;
  min_price: number | null;
  max_price: number | null;
  modal_price: number | null;
  avg_price: number | null;
  observations: number;
  sources: string[];
  has_min_max: boolean;
  record_type: string;
}

export interface PriceHistoryResponse {
  commodity_id: number;
  commodity_name: string;
  mandi_id: number | null;
  mandi_name: string | null;
  state_id: number | null;
  days: number;
  points: PriceHistoryPoint[];
  summary: {
    observations: number;
    latest_date: string | null;
    latest_modal_price: number | null;
    period_low_modal: number | null;
    period_high_modal: number | null;
    period_avg_modal: number | null;
    pct_change_over_window: number | null;
    volatility_pct: number | null;
  };
  data_notice: string;
}

export interface FavoriteItem {
  id: number;
  entity_type: "commodity" | "mandi";
  entity_id: number;
  name: string | null;
  created_at: string | null;
}

export interface PriceAlertItem {
  id: number;
  commodity_id: number;
  commodity_name: string | null;
  state_id: number | null;
  district_id: number | null;
  mandi_id: number | null;
  mandi_name: string | null;
  alert_type?: "target_price" | "pct_increase" | "pct_decrease" | "new_record";
  condition: "above" | "below";
  target_price: number;
  threshold_pct?: number | null;
  is_active: boolean;
  last_triggered_at: string | null;
  created_at: string | null;
}

export interface NotificationItem {
  id: number;
  price_alert_id: number | null;
  mandi_price_id: number | null;
  title: string;
  message: string;
  data: Record<string, unknown>;
  is_read: boolean;
  created_at: string | null;
}

export interface OverviewResponse {
  generated_at: string;
  reporting_period: {
    latest_market_date: string | null;
    record_type: string;
    label: string;
    last_synchronized_at: string | null;
  };
  counts: {
    states_and_uts_represented: number;
    states_represented: number;
    uts_represented: number;
    districts_reporting: number;
    mandis_reporting: number;
    mandis_in_master: number;
    commodities_reporting: number;
    daily_price_records: number;
    reporting_coverage_pct: number;
    open_anomaly_signals: number;
    high_severity_open_signals: number;
  };
  data_sources: Array<{
    code: string;
    name: string;
    organization: string;
    source_url: string;
    license_name: string;
    is_official: boolean;
    last_sync_at: string | null;
    last_success_at: string | null;
  }>;
  state_statistics: Array<{
    state_id: number;
    state_name: string;
    daily_records: number;
    reporting_mandis: number;
    commodities: number;
    avg_modal_price: number | null;
  }>;
  popular_commodities: Array<{
    commodity_id: number;
    commodity_name: string;
    daily_records: number;
    mandis: number;
    avg_modal_price: number | null;
  }>;
  disclaimer: string;
}

export interface AnomalyAlertItem {
  id: number;
  alert_type: string;
  severity: "low" | "medium" | "high";
  status: "open" | "reviewed" | "dismissed";
  title: string;
  explanation: string;
  metrics: Record<string, unknown>;
  market_date: string;
  mandi_id: number | null;
  mandi_name: string | null;
  district_id: number | null;
  commodity_id: number | null;
  commodity_name: string | null;
  state_id: number | null;
  state_name: string | null;
  created_at: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  disclaimer: string;
}

export interface ReportItem {
  id: string;
  report_type: string;
  title: string;
  format: "csv" | "xlsx" | "pdf";
  parameters: Record<string, unknown>;
  row_count: number;
  created_at: string | null;
  download_url: string;
}
