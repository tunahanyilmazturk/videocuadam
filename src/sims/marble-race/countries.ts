/** Yarisabilecek ulke havuzu. iso2 kodu flag-icons SVG dosya adidir (public/flags/<iso2>.svg). */
export type Country = { iso2: string; code: string; name: string; accent: string; /** Turkce ad */ tr: string };

export const COUNTRIES: Country[] = [
  { iso2: "tr", code: "TUR", name: "Türkiye", accent: "#e30a17", tr: "Türkiye" },
  { iso2: "us", code: "USA", name: "United States", accent: "#3c3b6e", tr: "ABD" },
  { iso2: "br", code: "BRA", name: "Brazil", accent: "#009c3b", tr: "Brezilya" },
  { iso2: "jp", code: "JPN", name: "Japan", accent: "#bc002d", tr: "Japonya" },
  { iso2: "de", code: "GER", name: "Germany", accent: "#ffce00", tr: "Almanya" },
  { iso2: "fr", code: "FRA", name: "France", accent: "#0055a4", tr: "Fransa" },
  { iso2: "gb", code: "GBR", name: "United Kingdom", accent: "#012169", tr: "Birleşik Krallık" },
  { iso2: "it", code: "ITA", name: "Italy", accent: "#008c45", tr: "İtalya" },
  { iso2: "es", code: "ESP", name: "Spain", accent: "#aa151b", tr: "İspanya" },
  { iso2: "ar", code: "ARG", name: "Argentina", accent: "#74acdf", tr: "Arjantin" },
  { iso2: "ca", code: "CAN", name: "Canada", accent: "#d52b1e", tr: "Kanada" },
  { iso2: "mx", code: "MEX", name: "Mexico", accent: "#006847", tr: "Meksika" },
  { iso2: "kr", code: "KOR", name: "South Korea", accent: "#0047a0", tr: "Güney Kore" },
  { iso2: "in", code: "IND", name: "India", accent: "#ff9933", tr: "Hindistan" },
  { iso2: "cn", code: "CHN", name: "China", accent: "#de2910", tr: "Çin" },
  { iso2: "au", code: "AUS", name: "Australia", accent: "#00008b", tr: "Avustralya" },
  { iso2: "nl", code: "NED", name: "Netherlands", accent: "#ae1c28", tr: "Hollanda" },
  { iso2: "pt", code: "POR", name: "Portugal", accent: "#046a38", tr: "Portekiz" },
  { iso2: "se", code: "SWE", name: "Sweden", accent: "#006aa7", tr: "İsveç" },
  { iso2: "no", code: "NOR", name: "Norway", accent: "#ba0c2f", tr: "Norveç" },
  { iso2: "ch", code: "SUI", name: "Switzerland", accent: "#d52b1e", tr: "İsviçre" },
  { iso2: "pl", code: "POL", name: "Poland", accent: "#dc143c", tr: "Polonya" },
  { iso2: "ua", code: "UKR", name: "Ukraine", accent: "#0057b7", tr: "Ukrayna" },
  { iso2: "gr", code: "GRE", name: "Greece", accent: "#0d5eaf", tr: "Yunanistan" },
  { iso2: "eg", code: "EGY", name: "Egypt", accent: "#ce1126", tr: "Mısır" },
  { iso2: "za", code: "RSA", name: "South Africa", accent: "#007749", tr: "Güney Afrika" },
  { iso2: "ng", code: "NGA", name: "Nigeria", accent: "#008751", tr: "Nijerya" },
  { iso2: "ma", code: "MAR", name: "Morocco", accent: "#c1272d", tr: "Fas" },
  { iso2: "sa", code: "KSA", name: "Saudi Arabia", accent: "#006c35", tr: "Suudi Arabistan" },
  { iso2: "id", code: "INA", name: "Indonesia", accent: "#ce1126", tr: "Endonezya" },
  { iso2: "be", code: "BEL", name: "Belgium", accent: "#fdda24", tr: "Belçika" },
  { iso2: "hr", code: "CRO", name: "Croatia", accent: "#171796", tr: "Hırvatistan" },
  { iso2: "dk", code: "DEN", name: "Denmark", accent: "#c8102e", tr: "Danimarka" },
  { iso2: "fi", code: "FIN", name: "Finland", accent: "#002f6c", tr: "Finlandiya" },
  { iso2: "ie", code: "IRL", name: "Ireland", accent: "#169b62", tr: "İrlanda" },
  { iso2: "nz", code: "NZL", name: "New Zealand", accent: "#00247d", tr: "Yeni Zelanda" },
  { iso2: "co", code: "COL", name: "Colombia", accent: "#fcd116", tr: "Kolombiya" },
  { iso2: "cl", code: "CHI", name: "Chile", accent: "#d52b1e", tr: "Şili" },
  { iso2: "vn", code: "VIE", name: "Vietnam", accent: "#da251d", tr: "Vietnam" },
  { iso2: "th", code: "THA", name: "Thailand", accent: "#2d2a4a", tr: "Tayland" },
];

export const countryByIso = (iso2: string): Country => {
  const c = COUNTRIES.find((x) => x.iso2 === iso2.toLowerCase());
  if (!c) throw new Error(`Bilinmeyen ulke: ${iso2}`);
  return c;
};
