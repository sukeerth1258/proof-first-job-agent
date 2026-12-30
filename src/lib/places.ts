import { normalise } from "./text";

/* Written out instead of read from Intl: Node and browsers ship different spellings, and a page must say the same on both. */
const LIST = "AFAfghanistan|ALAlbania|DZAlgeria|ADAndorra|AOAngola|AGAntigua and Barbuda|ARArgentina|AMArmenia|AUAustralia|ATAustria|AZAzerbaijan|BSBahamas|BHBahrain|BDBangladesh|BBBarbados|BYBelarus|BEBelgium|BZBelize|BJBenin|BTBhutan|BOBolivia|BABosnia and Herzegovina|BWBotswana|BRBrazil|BNBrunei|BGBulgaria|BFBurkina Faso|BIBurundi|KHCambodia|CMCameroon|CACanada|CVCape Verde|CFCentral African Republic|TDChad|CLChile|CNChina|COColombia|KMComoros|CRCosta Rica|HRCroatia|CUCuba|CYCyprus|CZCzechia|CDDR Congo|DKDenmark|DJDjibouti|DMDominica|DODominican Republic|ECEcuador|EGEgypt|SVEl Salvador|GQEquatorial Guinea|EREritrea|EEEstonia|SZEswatini|ETEthiopia|FJFiji|FIFinland|FRFrance|GAGabon|GMGambia|GEGeorgia|DEGermany|GHGhana|GRGreece|GDGrenada|GTGuatemala|GNGuinea|GWGuinea-Bissau|GYGuyana|HTHaiti|HNHonduras|HKHong Kong|HUHungary|ISIceland|INIndia|IDIndonesia|IRIran|IQIraq|IEIreland|ILIsrael|ITItaly|CIIvory Coast|JMJamaica|JPJapan|JOJordan|KZKazakhstan|KEKenya|KIKiribati|KWKuwait|KGKyrgyzstan|LALaos|LVLatvia|LBLebanon|LSLesotho|LRLiberia|LYLibya|LILiechtenstein|LTLithuania|LULuxembourg|MGMadagascar|MWMalawi|MYMalaysia|MVMaldives|MLMali|MTMalta|MRMauritania|MUMauritius|MXMexico|MDMoldova|MCMonaco|MNMongolia|MEMontenegro|MAMorocco|MZMozambique|MMMyanmar|NANamibia|NPNepal|NLNetherlands|NZNew Zealand|NINicaragua|NENiger|NGNigeria|KPNorth Korea|MKNorth Macedonia|NONorway|OMOman|PKPakistan|PSPalestine|PAPanama|PGPapua New Guinea|PYParaguay|PEPeru|PHPhilippines|PLPoland|PTPortugal|PRPuerto Rico|QAQatar|CGRepublic of the Congo|RORomania|RURussia|RWRwanda|KNSaint Kitts and Nevis|LCSaint Lucia|VCSaint Vincent and the Grenadines|WSSamoa|SMSan Marino|STSão Tomé and Príncipe|SASaudi Arabia|SNSenegal|RSSerbia|SCSeychelles|SLSierra Leone|SGSingapore|SKSlovakia|SISlovenia|SBSolomon Islands|SOSomalia|ZASouth Africa|KRSouth Korea|SSSouth Sudan|ESSpain|LKSri Lanka|SDSudan|SRSuriname|SESweden|CHSwitzerland|SYSyria|TWTaiwan|TJTajikistan|TZTanzania|THThailand|TLTimor-Leste|TGTogo|TOTonga|TTTrinidad and Tobago|TNTunisia|TRTurkey|TMTurkmenistan|UGUganda|UAUkraine|AEUnited Arab Emirates|GBUnited Kingdom|USUnited States|UYUruguay|UZUzbekistan|VUVanuatu|VAVatican City|VEVenezuela|VNVietnam|YEYemen|ZMZambia|ZWZimbabwe";
export const COUNTRIES = LIST.split("|").map((x) => ({ code: x.slice(0, 2), name: x.slice(2) }));
export const countryName = (code: string | null | undefined) => (code ? COUNTRIES.find((c) => c.code === code)?.name ?? code : null);

const lookup = new Map(COUNTRIES.map((c) => [normalise(c.name), c.code]));
for (const [k, v] of Object.entries({
  usa: "US", us: "US", "u.s.": "US", "u.s": "US", "united states of america": "US", uk: "GB", "u.k.": "GB", england: "GB", scotland: "GB", wales: "GB",
  uae: "AE", korea: "KR", "south korea": "KR", czechia: "CZ", "czech republic": "CZ", turkey: "TR", deutschland: "DE", holland: "NL", "the netherlands": "NL",
  "hong kong": "HK", taiwan: "TW", vietnam: "VN", ind: "IN",
})) lookup.set(k, v);
const CITIES: Record<string, string> = {};
for (const [code, list] of Object.entries({
  IN: "bengaluru bangalore mumbai delhi new-delhi hyderabad chennai pune kolkata gurugram gurgaon noida ahmedabad jaipur kochi indore coimbatore chandigarh lucknow visakhapatnam vijayawada trivandrum thiruvananthapuram",
  US: "san-francisco new-york new-york-city nyc seattle boston austin chicago los-angeles denver atlanta miami san-diego palo-alto mountain-view sunnyvale san-jose washington-dc portland philadelphia dallas houston salt-lake-city south-san-francisco",
  GB: "london manchester edinburgh bristol cambridge oxford leeds glasgow birmingham", IE: "dublin cork", DE: "berlin munich münchen hamburg frankfurt cologne köln stuttgart düsseldorf leipzig",
  FR: "paris lyon toulouse nantes", ES: "madrid barcelona valencia", NL: "amsterdam rotterdam utrecht eindhoven", SG: "singapore", AU: "sydney melbourne brisbane perth canberra",
  CA: "toronto vancouver montreal ottawa calgary waterloo", JP: "tokyo osaka kyoto", KR: "seoul", AE: "dubai abu-dhabi", BR: "são-paulo sao-paulo rio-de-janeiro", PL: "warsaw krakow kraków wroclaw",
  SE: "stockholm gothenburg", DK: "copenhagen", NO: "oslo", FI: "helsinki", CH: "zurich zürich geneva", AT: "vienna", BE: "brussels", PT: "lisbon porto", IT: "milan rome",
  IL: "tel-aviv", MX: "mexico-city guadalajara", ID: "jakarta", MY: "kuala-lumpur", PH: "manila", TH: "bangkok", VN: "ho-chi-minh-city hanoi", RO: "bucharest", CZ: "prague", HU: "budapest", ZA: "cape-town johannesburg", KE: "nairobi", NG: "lagos", EG: "cairo", AR: "buenos-aires", CO: "bogota bogotá", CL: "santiago", NZ: "auckland wellington", CN: "beijing shanghai shenzhen",
})) for (const c of list.split(" ")) CITIES[normalise(c.replace(/-/g, " "))] = code;
const US_STATE = /,\s*(A[LKZR]|C[AOT]|D[EC]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])\b/;

/** Best reading of a free-text location. Returns null rather than guessing. */
export function parsePlace(raw: string | null | undefined): { country: string | null; city: string | null } {
  if (!raw) return { country: null, city: null };
  const first = raw.split(/[;|•]|\bor\b/i)[0]!;
  const parts = first.split(/[,()/–-]/).map((p) => p.trim()).filter(Boolean);
  let country: string | null = null, city: string | null = null;
  for (const p of [...parts].reverse()) {
    const n = normalise(p).replace(/\b(remote|hybrid|onsite|hq|office|area|metro|greater)\b/g, "").trim();
    if (!country && lookup.has(n)) country = lookup.get(n)!;
    if (CITIES[n]) { city = p.replace(/\b(remote|hybrid|hq|office)\b/gi, "").trim(); country ??= CITIES[n]!; }
  }
  if (US_STATE.test(first) && country !== "IN" && country !== "CA") { country = "US"; city ??= parts[0] ?? null; }
  if (!country) for (const [n, code] of lookup) if (n.length > 3 && new RegExp(`\\b${n.replace(/[.+#]/g, "\\$&")}\\b`).test(normalise(first))) { country = code; break; }
  return { country, city };
}
