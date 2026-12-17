"use client";

import React from "react";
import { Volume2 } from "lucide-react";
import type { LanguageCode } from "@/types/api";
import { getLocaleForLang } from "@/i18n/translations";

interface CommodityImageProps {
  commodityName: string;
  size?: "sm" | "md";
}

interface ProductTheme {
  bg: string;
  accent: string;
  emoji: string;
}

function getProductTheme(name: string): ProductTheme {
  const n = name.toLowerCase();
  if (n.includes("chili") || n.includes("chilli"))
    return { bg: "bg-red-50 border-red-200", accent: "text-red-700", emoji: "🌶️" };
  if (n.includes("tomato"))
    return { bg: "bg-red-50 border-red-200", accent: "text-red-600", emoji: "🍅" };
  if (n.includes("onion"))
    return { bg: "bg-purple-50 border-purple-200", accent: "text-purple-700", emoji: "🧅" };
  if (n.includes("potato"))
    return { bg: "bg-amber-50 border-amber-200", accent: "text-amber-800", emoji: "🥔" };
  if (n.includes("garlic"))
    return { bg: "bg-stone-50 border-stone-200", accent: "text-stone-700", emoji: "🧄" };
  if (n.includes("carrot"))
    return { bg: "bg-orange-50 border-orange-200", accent: "text-orange-700", emoji: "🥕" };
  if (n.includes("corn") || n.includes("maize"))
    return { bg: "bg-yellow-50 border-yellow-200", accent: "text-yellow-700", emoji: "🌽" };
  if (n.includes("paddy") || n.includes("rice") || n.includes("wheat") || n.includes("jowar") || n.includes("bajra") || n.includes("millet") || n.includes("ragi"))
    return { bg: "bg-amber-50 border-amber-200", accent: "text-amber-800", emoji: "🌾" };
  if (n.includes("banana"))
    return { bg: "bg-yellow-50 border-yellow-200", accent: "text-yellow-700", emoji: "🍌" };
  if (n.includes("mango"))
    return { bg: "bg-orange-50 border-orange-200", accent: "text-orange-700", emoji: "🥭" };
  if (n.includes("apple"))
    return { bg: "bg-red-50 border-red-200", accent: "text-red-700", emoji: "🍎" };
  if (n.includes("grape"))
    return { bg: "bg-purple-50 border-purple-200", accent: "text-purple-700", emoji: "🍇" };
  if (n.includes("lemon") || n.includes("lime") || n.includes("orange") || n.includes("mousambi"))
    return { bg: "bg-lime-50 border-lime-200", accent: "text-lime-700", emoji: "🍋" };
  if (n.includes("coconut") || n.includes("copra"))
    return { bg: "bg-emerald-50 border-emerald-200", accent: "text-emerald-800", emoji: "🥥" };
  if (n.includes("groundnut") || n.includes("peanut") || n.includes("cashew") || n.includes("almond"))
    return { bg: "bg-amber-50 border-amber-200", accent: "text-amber-900", emoji: "🥜" };
  if (n.includes("brinjal") || n.includes("eggplant"))
    return { bg: "bg-purple-50 border-purple-200", accent: "text-purple-800", emoji: "🍆" };
  if (n.includes("cabbage") || n.includes("cauliflower") || n.includes("spinach") || n.includes("leaf") || n.includes("bhindi") || n.includes("gourd") || n.includes("beans") || n.includes("peas") || n.includes("cucumber"))
    return { bg: "bg-[#EAF6EE] border-[#CBE4D3]", accent: "text-[#105C35]", emoji: "🥬" };
  if (n.includes("cotton"))
    return { bg: "bg-slate-50 border-slate-200", accent: "text-slate-700", emoji: "☁️" };
  if (n.includes("turmeric") || n.includes("ginger") || n.includes("coriander") || n.includes("cumin") || n.includes("cardamom") || n.includes("pepper"))
    return { bg: "bg-orange-50 border-orange-200", accent: "text-orange-800", emoji: "🫚" };
  if (n.includes("flower") || n.includes("jasmine") || n.includes("rose") || n.includes("marigold"))
    return { bg: "bg-pink-50 border-pink-200", accent: "text-pink-700", emoji: "🌼" };
  return { bg: "bg-[#EAF6EE] border-[#CBE4D3]", accent: "text-[#105C35]", emoji: "🌱" };
}

export function CommodityImage({ commodityName, size = "sm" }: CommodityImageProps) {
  const theme = getProductTheme(commodityName);
  const dim = size === "md" ? "w-12 h-12 text-2xl" : "w-9 h-9 text-lg";
  return (
    <div
      className={`${dim} rounded-xl border ${theme.bg} ${theme.accent} shrink-0 flex items-center justify-center select-none`}
      aria-hidden="true"
      title={commodityName}
    >
      <span role="img" aria-label={commodityName}>
        {theme.emoji}
      </span>
    </div>
  );
}

export function SpeakPriceButton({
  commodityName,
  mandiName,
  modalPrice,
  language,
}: {
  commodityName: string;
  mandiName: string;
  modalPrice: number | null;
  language: LanguageCode;
}) {
  const handleSpeak = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const priceText =
      modalPrice !== null
        ? language === "te"
          ? `${Math.round(modalPrice)} రూపాయలు క్వింటాల్`
          : `${Math.round(modalPrice)} rupees per quintal`
        : language === "te"
        ? "ధర అందుబాటులో లేదు"
        : "price not available";
    const text =
      language === "te"
        ? `${commodityName}, ${mandiName}. మోడల్ ధర ${priceText}.`
        : `${commodityName} at ${mandiName}. Modal price ${priceText}.`;
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = getLocaleForLang(language);
    utter.rate = 0.92;
    window.speechSynthesis.speak(utter);
  };

  return (
    <button
      type="button"
      onClick={handleSpeak}
      className="p-2 rounded-lg border border-[#DCE5DC] bg-[#F7F9F7] hover:bg-[#EAF6EE] text-[#105C35]"
      title={language === "te" ? "వినండి" : "Listen"}
      aria-label={`Listen to price for ${commodityName}`}
    >
      <Volume2 className="w-4 h-4" />
    </button>
  );
}
