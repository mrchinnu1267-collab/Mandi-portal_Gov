export const COMMODITY_ALIASES: Record<string, string> = {
  "chili red": "మిర్చి ఎండు మిరప लाल मिर्च mirchi",
  "green chilli": "పచ్చిమిర్చి हरी मिर्च hari mirch",
  "paddy(common)": "వరి ధాన్యం धान dhan",
  "paddy(fine/superfine/grade a)": "సన్న వరి ధాన్యం धान dhan",
  rice: "బియ్యం चावल chawal",
  wheat: "గోధుమలు गेहूं gehu",
  maize: "మొక్కజొన్న मक्का makka corn",
  onion: "ఉల్లిపాయ प्याज pyaz",
  tomato: "టమాటా టొమాటో टमाटर tamatar",
  potato: "బంగాళాదుంప ఆలూ आलू aloo",
  cotton: "పత్తి कपास kapas",
  groundnut: "వేరుశనగ मूंगफली moongfali peanut",
  turmeric: "పసుపు हल्दी haldi",
  banana: "అరటి केला kela",
  mango: "మామిడి आम aam",
  "bengal gram(gram)(whole)": "శనగలు चना chana",
  "red gram/arhar/tur(whole)": "కందులు अरहर तुअर tur dal",
  "green gram(moong)(whole)": "పెసలు मूंग moong",
  "black gram(urd beans)(whole)": "మినుములు उड़द urad",
  soyabean: "సోయాబీన్ सोयाबीन",
  garlic: "వెల్లుల్లి लहसुन lahsun",
  "ginger(green)": "అల్లం अदरक adrak",
  coconut: "కొబ్బరి नारियल nariyal",
  brinjal: "వంకాయ बैंगन baingan",
  cabbage: "క్యాబేజీ पत्ता गोभी",
  cauliflower: "కాలీఫ్లవర్ फूल गोभी",
  "bhindi(ladies finger)": "బెండకాయ भिंडी bhindi okra",
};

export const STATE_ALIASES: Record<string, string> = {
  "andhra pradesh": "ఆంధ్రప్రదేశ్ आंध्र प्रदेश ap",
  telangana: "తెలంగాణ तेलंगाना ts",
  karnataka: "కర్ణాటక कर्नाटक",
  "tamil nadu": "తమిళనాడు तमिलनाडु",
  maharashtra: "మహారాష్ట్ర महाराष्ट्र",
  kerala: "కేరళ केरल",
  odisha: "ఒడిశా ओडिशा",
  gujarat: "గుజరాత్ गुजरात",
  punjab: "పంజాబ్ पंजाब",
  rajasthan: "రాజస్థాన్ राजस्थान",
  "uttar pradesh": "ఉత్తరప్రదేశ్ उत्तर प्रदेश up",
  "madhya pradesh": "మధ్యప్రదేశ్ मध्य प्रदेश mp",
  "west bengal": "పశ్చిమ బెంగాల్ पश्चिम बंगाल",
  bihar: "బీహార్ बिहार",
};

export function getCommoditySearchAlias(name: string): string {
  return COMMODITY_ALIASES[name.trim().toLowerCase()] || "";
}

export function getStateSearchAlias(name: string): string {
  return STATE_ALIASES[name.trim().toLowerCase()] || "";
}
