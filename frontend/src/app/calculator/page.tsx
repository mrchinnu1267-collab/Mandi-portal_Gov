"use client";

import React, { useEffect, useState } from "react";
import { Calculator, Info } from "lucide-react";
import { ErrorBanner } from "@/components/StatusStates";
import { SearchableSelect } from "@/components/SearchableSelect";
import { getCommoditySearchAlias, translateCommodityName } from "@/i18n/localNames";
import { formatINR } from "@/i18n/translations";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { CommodityItem, MandiItem } from "@/types/api";

interface EstimateResult {
  quantity_entered: number;
  unit_entered: string;
  quantity_kg: number;
  quantity_quintals: number;
  expected_price_per_quintal: number;
  gross_selling_value: number;
  transport_cost: number;
  handling_cost: number;
  total_costs: number;
  estimated_net_proceeds: number;
  reference_latest_price: {
    modal_price: number | null;
    market_date: string;
  } | null;
  disclaimer: string;
}

export default function CalculatorPage() {
  const { language, t } = useAuth();
  const [commodities, setCommodities] = useState<CommodityItem[]>([]);
  const [mandis, setMandis] = useState<MandiItem[]>([]);

  const [commodityId, setCommodityId] = useState<string>("");
  const [mandiId, setMandiId] = useState<string>("");
  const [quantity, setQuantity] = useState<string>("10");
  const [unit, setUnit] = useState<"quintal" | "kg">("quintal");
  const [expectedPrice, setExpectedPrice] = useState<string>("2500");
  const [transportCost, setTransportCost] = useState<string>("500");
  const [handlingCost, setHandlingCost] = useState<string>("200");

  const [result, setResult] = useState<EstimateResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      apiFetch<{ items: CommodityItem[] }>("/api/v1/commodities?limit=150", { cacheable: true }),
      apiFetch<{ items: MandiItem[] }>("/api/v1/mandis?limit=150", { cacheable: true }),
    ])
      .then(([cRes, mRes]) => {
        setCommodities(cRes.items);
        setMandis(mRes.items);
        if (cRes.items[0]) {
          setCommodityId(String(cRes.items[0].id));
          if (cRes.items[0].latest?.avg_modal_price) {
            setExpectedPrice(String(Math.round(cRes.items[0].latest.avg_modal_price)));
          }
        }
      })
      .catch(() => undefined);
  }, []);

  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<EstimateResult>("/api/v1/calculator/estimate", {
        method: "POST",
        body: JSON.stringify({
          commodity_id: commodityId ? Number(commodityId) : null,
          mandi_id: mandiId ? Number(mandiId) : null,
          quantity: Number(quantity),
          unit,
          expected_price_per_quintal: Number(expectedPrice),
          transport_cost: Number(transportCost || 0),
          handling_cost: Number(handlingCost || 0),
        }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#202820] flex items-center gap-2">
          <Calculator className="w-6 h-6 text-[#168447]" />
          <span>{t("navCalculator")}</span>
        </h1>
        <p className="text-sm text-[#5A665A]">
          Estimate gross selling value and net proceeds after transport and handling costs.
        </p>
      </div>

      {error && <ErrorBanner message={error} />}

      <form
        onSubmit={handleCalculate}
        className="bg-white border border-[#DCE5DC] rounded-2xl p-6 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("commodityLabel")}
            </label>
            <SearchableSelect
              options={commodities.map((c) => ({
                value: String(c.id),
                label: translateCommodityName(c.name, language),
                sublabel: getCommoditySearchAlias(c.name),
              }))}
              value={commodityId}
              onChange={(val) => {
                setCommodityId(val);
                const found = commodities.find((c) => String(c.id) === val);
                if (found?.latest?.avg_modal_price) {
                  setExpectedPrice(String(Math.round(found.latest.avg_modal_price)));
                }
              }}
              allLabel={t("allCommodities")}
              searchPlaceholder={t("searchCommodityPlaceholder")}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("mandiLabel")}
            </label>
            <SearchableSelect
              options={mandis.map((m) => ({
                value: String(m.id),
                label: m.name,
                sublabel: m.district_name || undefined,
              }))}
              value={mandiId}
              onChange={(val) => setMandiId(val)}
              allLabel={t("allMandis")}
              searchPlaceholder={t("searchMandiPlaceholder")}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("quantityLabel")}
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
              />
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as "quintal" | "kg")}
                className="rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
              >
                <option value="quintal">{t("quintalsLabel")}</option>
                <option value="kg">{t("kilogramsLabel")}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("expectedPriceLabel")}
            </label>
            <input
              type="number"
              step="1"
              min="1"
              required
              value={expectedPrice}
              onChange={(e) => setExpectedPrice(e.target.value)}
              className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("transportCostLabel")}
            </label>
            <input
              type="number"
              min="0"
              value={transportCost}
              onChange={(e) => setTransportCost(e.target.value)}
              className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("handlingCostLabel")}
            </label>
            <input
              type="number"
              min="0"
              value={handlingCost}
              onChange={(e) => setHandlingCost(e.target.value)}
              className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="px-6 py-2.5 rounded-xl bg-[#168447] hover:bg-[#105C35] text-white font-medium text-sm transition-colors"
        >
          {busy ? t("calculatingLabel") : t("calculateProceeds")}
        </button>
      </form>

      {result && (
        <div className="bg-white border border-[#168447] rounded-2xl p-6 space-y-4">
          <h2 className="font-bold text-lg text-[#105C35]">{t("estimatedSummaryTitle")}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#F7F9F7] rounded-xl p-3.5">
              <div className="text-xs text-[#5A665A]">{t("quantityQuintalsLabel")}</div>
              <div className="text-lg font-bold mt-0.5">{result.quantity_quintals} qtl</div>
            </div>
            <div className="bg-[#F7F9F7] rounded-xl p-3.5">
              <div className="text-xs text-[#5A665A]">{t("grossValueLabel")}</div>
              <div className="text-lg font-bold mt-0.5">
                {formatINR(result.gross_selling_value, language)}
              </div>
            </div>
            <div className="bg-[#F7F9F7] rounded-xl p-3.5">
              <div className="text-xs text-[#5A665A]">{t("totalExpensesLabel")}</div>
              <div className="text-lg font-bold text-amber-800 mt-0.5">
                {formatINR(result.total_costs, language)}
              </div>
            </div>
            <div className="bg-[#EAF6EE] rounded-xl p-3.5">
              <div className="text-xs text-[#105C35]">{t("netProceedsLabel")}</div>
              <div className="text-lg font-bold text-[#105C35] mt-0.5">
                {formatINR(result.estimated_net_proceeds, language)}
              </div>
            </div>
          </div>
          <div className="flex items-start gap-2 text-xs text-[#5A665A] bg-[#F7F9F7] p-3 rounded-lg">
            <Info className="w-4 h-4 text-[#E9A23B] shrink-0 mt-0.5" />
            <span>{result.disclaimer || t("estimateNotice")}</span>
          </div>
        </div>
      )}
    </div>
  );
}
