"use client";

import React, { useState } from "react";
import { Volume2 } from "lucide-react";
import type { LanguageCode } from "@/types/api";
import { getLocaleForLang } from "@/i18n/translations";

interface CommodityImageProps {
  commodityName: string;
  imagePath?: string | null;
  altText?: string | null;
  size?: "sm" | "md";
}

export function resolveCommodityImagePath(name: string, explicitPath?: string | null): string {
  if (explicitPath && explicitPath.startsWith("/")) return explicitPath;
  const n = name.toLowerCase();
  if (n.includes("chili") || n.includes("chilli")) return "/commodities/chilli.svg";
  if (n.includes("tomato")) return "/commodities/tomato.svg";
  if (n.includes("onion")) return "/commodities/onion.svg";
  if (n.includes("potato")) return "/commodities/potato.svg";
  if (n.includes("paddy") || n.includes("rice")) return "/commodities/rice.svg";
  if (n.includes("wheat")) return "/commodities/wheat.svg";
  if (n.includes("maize") || n.includes("corn")) return "/commodities/maize.svg";
  if (n.includes("cotton")) return "/commodities/cotton.svg";
  if (n.includes("groundnut") || n.includes("peanut") || n.includes("cashew"))
    return "/commodities/groundnut.svg";
  if (n.includes("turmeric") || n.includes("ginger") || n.includes("garlic") || n.includes("coriander") || n.includes("cumin") || n.includes("cardamom") || n.includes("pepper"))
    return "/commodities/turmeric.svg";
  if (n.includes("gram") || n.includes("dal") || n.includes("arhar") || n.includes("tur") || n.includes("moong") || n.includes("urd") || n.includes("lentil") || n.includes("peas") || n.includes("beans"))
    return "/commodities/pulses.svg";
  if (n.includes("soyabean") || n.includes("mustard") || n.includes("sunflower") || n.includes("sesamum") || n.includes("castor"))
    return "/commodities/oilseeds.svg";
  if (n.includes("banana") || n.includes("mango") || n.includes("apple") || n.includes("grape") || n.includes("orange") || n.includes("lemon") || n.includes("coconut") || n.includes("papaya") || n.includes("guava") || n.includes("pomegranate"))
    return "/commodities/fruits.svg";
  if (n.includes("brinjal") || n.includes("cabbage") || n.includes("cauliflower") || n.includes("bhindi") || n.includes("gourd") || n.includes("carrot") || n.includes("pumpkin") || n.includes("spinach") || n.includes("cucumber"))
    return "/commodities/vegetables.svg";
  if (n.includes("flower") || n.includes("jasmine") || n.includes("rose") || n.includes("marigold"))
    return "/commodities/flowers.svg";
  return "/commodities/default.svg";
}

export function CommodityImage({
  commodityName,
  imagePath,
  altText,
  size = "sm",
}: CommodityImageProps) {
  const [src, setSrc] = useState(() => resolveCommodityImagePath(commodityName, imagePath));
  const dim = size === "md" ? "w-12 h-12" : "w-9 h-9";

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={altText || `${commodityName} produce`}
      loading="lazy"
      onError={() => {
        if (src !== "/commodities/default.svg") setSrc("/commodities/default.svg");
      }}
      className={`${dim} rounded-xl border border-[#DCE5DC] object-cover shrink-0 bg-[#EAF6EE]`}
    />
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
          : language === "hi"
          ? `${Math.round(modalPrice)} रुपये प्रति क्विंटल`
          : `${Math.round(modalPrice)} rupees per quintal`
        : language === "te"
        ? "ధర అందుబాటులో లేదు"
        : language === "hi"
        ? "भाव उपलब्ध नहीं है"
        : "price not available";
    const text =
      language === "te"
        ? `${commodityName}, ${mandiName}. మోడల్ ధర ${priceText}.`
        : language === "hi"
        ? `${commodityName}, ${mandiName}। मॉडल भाव ${priceText}।`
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
      title={language === "te" ? "వినండి" : language === "hi" ? "सुनें" : "Listen"}
      aria-label={`Listen to price for ${commodityName}`}
    >
      <Volume2 className="w-4 h-4" />
    </button>
  );
}
