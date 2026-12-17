import type { LanguageCode } from "@/types/api";

export const COMMODITY_TRANSLATIONS: Record<string, { te: string; hi: string; aliases?: string }> = {
  "chili red": { te: "ఎండు మిర్చి (Chili Red)", hi: "लाल मिर्च (Chili Red)", aliases: "mirchi mirapa" },
  "dry chillies": { te: "ఎండు మిరపకాయలు (Dry Chillies)", hi: "सूखी मिर्च (Dry Chillies)", aliases: "mirchi" },
  "green chilli": { te: "పచ్చిమిర్చి (Green Chilli)", hi: "हरी मिर्च (Green Chilli)", aliases: "hari mirch" },
  "paddy(common)": { te: "వరి ధాన్యం (Paddy)", hi: "धान (Paddy)", aliases: "vari dhan" },
  "paddy(fine/superfine/grade a)": { te: "సన్న వరి (Paddy Grade A)", hi: "उत्तम धान (Paddy Grade A)", aliases: "sanna vari dhan" },
  "paddy(basmati)": { te: "బాస్మతి వరి (Paddy Basmati)", hi: "बासमती धान (Paddy Basmati)", aliases: "basmati" },
  rice: { te: "బియ్యం (Rice)", hi: "चावल (Rice)", aliases: "biyyam chawal" },
  wheat: { te: "గోధుమలు (Wheat)", hi: "गेहूं (Wheat)", aliases: "godhumalu gehu" },
  maize: { te: "మొక్కజొన్న (Maize)", hi: "मक्का (Maize)", aliases: "mokkajonna makka corn" },
  "jowar(sorghum)": { te: "జొన్నలు (Jowar)", hi: "ज्वार (Jowar)", aliases: "jonna" },
  "bajra(pearl millet/cumbu)": { te: "సజ్జలు (Bajra)", hi: "बाजरा (Bajra)", aliases: "sajjalu" },
  "ragi(finger millet)": { te: "రాగులు (Ragi)", hi: "रागी (Ragi)", aliases: "ragulu" },
  onion: { te: "ఉల్లిపాయ (Onion)", hi: "प्याज (Onion)", aliases: "ullipaya pyaz" },
  "onion green": { te: "ఉల్లికాడలు (Onion Green)", hi: "हरा प्याज (Onion Green)", aliases: "spring onion" },
  tomato: { te: "టమాటా (Tomato)", hi: "टमाटर (Tomato)", aliases: "tamata tamatar" },
  potato: { te: "బంగాళాదుంప (Potato)", hi: "आलू (Potato)", aliases: "bangaladumpa aloo" },
  cotton: { te: "పత్తి (Cotton)", hi: "कपास (Cotton)", aliases: "patti kapas" },
  groundnut: { te: "వేరుశనగ (Groundnut)", hi: "मूंगफली (Groundnut)", aliases: "verusenaga moongfali peanut" },
  "groundnut pods(raw)": { te: "పచ్చి వేరుశనగ (Groundnut Pods)", hi: "कच्ची मूंगफली (Groundnut Pods)" },
  turmeric: { te: "పసుపు (Turmeric)", hi: "हल्दी (Turmeric)", aliases: "pasupu haldi" },
  "turmeric(raw)": { te: "పచ్చి పసుపు (Turmeric Raw)", hi: "कच्ची हल्दी (Turmeric Raw)" },
  banana: { te: "అరటి (Banana)", hi: "केला (Banana)", aliases: "arati kela" },
  "banana - green": { te: "అరటికాయ (Banana Green)", hi: "कच्चा केला (Banana Green)" },
  mango: { te: "మామిడి (Mango)", hi: "आम (Mango)", aliases: "mamidi aam" },
  apple: { te: "ఆపిల్ (Apple)", hi: "सेब (Apple)", aliases: "seb" },
  grapes: { te: "ద్రాక్ష (Grapes)", hi: "अंगूर (Grapes)", aliases: "draksha angoor" },
  orange: { te: "నారింజ (Orange)", hi: "संतरा (Orange)", aliases: "santra" },
  lemon: { te: "నిమ్మకాయ (Lemon)", hi: "नींबू (Lemon)", aliases: "nimmakaya nimbu" },
  pomegranate: { te: "దానిమ్మ (Pomegranate)", hi: "अनार (Pomegranate)", aliases: "danimmakaya anar" },
  papaya: { te: "బొప్పాయి (Papaya)", hi: "पपीता (Papaya)", aliases: "boppayi papita" },
  guava: { te: "జామకాయ (Guava)", hi: "अमरूद (Guava)", aliases: "jamakaya amrood" },
  "water melon": { te: "పుచ్చకాయ (Water Melon)", hi: "तरबूज (Water Melon)", aliases: "tarbooj" },
  "bengal gram(gram)(whole)": { te: "శనగలు (Bengal Gram)", hi: "चना (Bengal Gram)", aliases: "sanagalu chana" },
  "bengal gram dal(chana dal)": { te: "శనగపప్పు (Chana Dal)", hi: "चना दाल (Chana Dal)" },
  "red gram/arhar/tur(whole)": { te: "కందులు (Red Gram / Tur)", hi: "अरहर / तुअर (Red Gram)", aliases: "kandulu tur" },
  "red gram split/arhar dal/tur dal": { te: "కందిపప్పు (Tur Dal)", hi: "तुअर दाल (Tur Dal)" },
  "green gram(moong)(whole)": { te: "పెసలు (Green Gram / Moong)", hi: "मूंग (Green Gram)", aliases: "pesalu moong" },
  "green gram dal(moong dal)": { te: "పెసరపప్పు (Moong Dal)", hi: "मूंग दाल (Moong Dal)" },
  "black gram(urd beans)(whole)": { te: "మినుములు (Black Gram / Urd)", hi: "उड़द (Black Gram)", aliases: "minumulu urad" },
  "black gram dal(urd dal)": { te: "మినప్పప్పు (Urd Dal)", hi: "उड़द दाल (Urd Dal)" },
  "lentil(masur)(whole)": { te: "మసూర్ పప్పు (Lentil)", hi: "मसूर (Lentil)" },
  "kabuli chana(chickpeas-white)": { te: "కాబూలీ శనగలు (Kabuli Chana)", hi: "काबुली चना (Kabuli Chana)" },
  soyabean: { te: "సోయాబీన్ (Soyabean)", hi: "सोयाबीन (Soyabean)" },
  mustard: { te: "ఆవాలు (Mustard)", hi: "सरसों (Mustard)", aliases: "avalu sarson" },
  "sunflower/sunflower seed": { te: "పొద్దుతిరుగుడు (Sunflower)", hi: "सूरजमुखी (Sunflower)" },
  "sesamum(sesame,gingelly,til)": { te: "నువ్వులు (Sesame / Til)", hi: "तिल (Sesame)", aliases: "nuvvulu til" },
  "castor seed": { te: "ఆముదాలు (Castor Seed)", hi: "अरंडी (Castor Seed)" },
  garlic: { te: "వెల్లుల్లి (Garlic)", hi: "लहसुन (Garlic)", aliases: "vellulli lahsun" },
  "ginger(green)": { te: "అల్లం (Ginger)", hi: "अदरक (Ginger)", aliases: "allam adrak" },
  "ginger(dry)": { te: "శొంఠి (Ginger Dry)", hi: "सोंठ (Ginger Dry)" },
  "coriander(leaves)": { te: "కొత్తిమీర (Coriander Leaves)", hi: "धनिया पत्ती (Coriander Leaves)" },
  "corriander seed": { te: "ధనియాలు (Coriander Seed)", hi: "धनिया बीज (Coriander Seed)" },
  "cummin seed(jeera)": { te: "జీలకర్ర (Cumin / Jeera)", hi: "जीरा (Cumin / Jeera)" },
  "black pepper": { te: "మిరియాలు (Black Pepper)", hi: "काली मिर्च (Black Pepper)" },
  cardamom: { te: "యాలకులు (Cardamom)", hi: "इलायची (Cardamom)" },
  tamarind: { te: "చింతపండు (Tamarind)", hi: "इमली (Tamarind)" },
  "tamarind fruit": { te: "చింతపండు (Tamarind Fruit)", hi: "इमली (Tamarind Fruit)" },
  coconut: { te: "కొబ్బరి (Coconut)", hi: "नारियल (Coconut)", aliases: "kobbari nariyal" },
  "tender coconut": { te: "లేత కొబ్బరి (Tender Coconut)", hi: "हरा नारियल (Tender Coconut)" },
  copra: { te: "ఎండు కొబ్బరి (Copra)", hi: "खोपरा (Copra)" },
  brinjal: { te: "వంకాయ (Brinjal)", hi: "बैंगन (Brinjal)", aliases: "vankaya baingan" },
  cabbage: { te: "క్యాబేజీ (Cabbage)", hi: "पत्ता गोभी (Cabbage)" },
  cauliflower: { te: "కాలీఫ్లవర్ (Cauliflower)", hi: "फूल गोभी (Cauliflower)" },
  "bhindi(ladies finger)": { te: "బెండకాయ (Ladies Finger)", hi: "भिंडी (Ladies Finger)", aliases: "bendakaya bhindi okra" },
  "ladies finger": { te: "బెండకాయ (Ladies Finger)", hi: "भिंडी (Ladies Finger)", aliases: "bendakaya bhindi okra" },
  "bitter gourd": { te: "కాకరకాయ (Bitter Gourd)", hi: "करेला (Bitter Gourd)", aliases: "kakarakaya karela" },
  "bottle gourd": { te: "సొరకాయ (Bottle Gourd)", hi: "लौकी (Bottle Gourd)", aliases: "sorakaya lauki" },
  "ridgeguard(tori)": { te: "బీరకాయ (Ridge Gourd)", hi: "तोरई (Ridge Gourd)", aliases: "beerakaya tori" },
  pumpkin: { te: "గుమ్మడికాయ (Pumpkin)", hi: "कद्दू (Pumpkin)" },
  carrot: { te: "క్యారెట్ (Carrot)", hi: "गाजर (Carrot)", aliases: "gajar" },
  raddish: { te: "ముల్లంగి (Radish)", hi: "मूली (Radish)" },
  "cucumbar(kheera)": { te: "దోసకాయ (Cucumber)", hi: "खीरा (Cucumber)", aliases: "dosakaya kheera" },
  drumstick: { te: "మునగకాయ (Drumstick)", hi: "सहजन (Drumstick)" },
  beans: { te: "చిక్కుడు (Beans)", hi: "फली / बीन्स (Beans)" },
  "green peas": { te: "పచ్చి బఠానీ (Green Peas)", hi: "हरी मटर (Green Peas)" },
  spinach: { te: "పాలకూర (Spinach)", hi: "पालक (Spinach)" },
  "gur(jaggery)": { te: "బెల్లం (Jaggery)", hi: "गुड़ (Jaggery)", aliases: "bellam gud" },
  sugarcane: { te: "చెరకు (Sugarcane)", hi: "गन्ना (Sugarcane)", aliases: "cheraku ganna" },
  "sweet potato": { te: "చిలగడదుంప (Sweet Potato)", hi: "शकरकंद (Sweet Potato)" },
  jasmine: { te: "మల్లెపూలు (Jasmine)", hi: "चमेली (Jasmine)" },
  "rose(local)": { te: "గులాబీ (Rose)", hi: "गुलाब (Rose)" },
  "marigold(loose)": { te: "బంతిపూలు (Marigold)", hi: "गेंदा (Marigold)" },
  tobacco: { te: "పొగాకు (Tobacco)", hi: "तंबाकू (Tobacco)" },
  cashewnuts: { te: "జీడిపప్పు (Cashewnuts)", hi: "काजू (Cashewnuts)" },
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

export function translateCommodityName(name: string, lang: LanguageCode): string {
  if (!name) return name;
  const entry = COMMODITY_TRANSLATIONS[name.trim().toLowerCase()];
  if (!entry) return name;
  if (lang === "te") return entry.te;
  if (lang === "hi") return entry.hi;
  return name;
}

export function getCommoditySearchAlias(name: string): string {
  const entry = COMMODITY_TRANSLATIONS[name.trim().toLowerCase()];
  if (!entry) return "";
  return `${entry.te} ${entry.hi} ${entry.aliases || ""}`.trim();
}

export function getStateSearchAlias(name: string): string {
  return STATE_ALIASES[name.trim().toLowerCase()] || "";
}
