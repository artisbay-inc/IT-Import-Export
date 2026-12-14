// Sample auction lots in the supplier's (AJES-style) CSV layout, so the demo
// runs through exactly the same importer the real feed will use.

export function sampleCsv(count = 2400, seedValue = 20261209): string {
  let seed = seedValue;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];

  // make, model, chassis code, grades, body, cc, [year from, to], [start price low, high] in yen
  const MODELS: [string, string, string, string[], string, number, [number, number], [number, number]][] = [
    ["TOYOTA", "HIACE VAN", "GDH201V", ["Super GL", "DX", "Super GL Dark Prime"], "van", 2800, [2014, 2024], [2.2e6, 4.8e6]],
    ["TOYOTA", "LAND CRUISER PRADO", "TRJ150W", ["TX", "TX L Package", "TZ-G"], "suv", 2700, [2012, 2023], [2.4e6, 6.2e6]],
    ["TOYOTA", "COROLLA FIELDER", "NZE164G", ["1.5X", "1.5G", "Hybrid G"], "wagon", 1500, [2014, 2021], [3.5e5, 1.3e6]],
    ["TOYOTA", "PROBOX", "NCP160V", ["DX Comfort", "GL"], "wagon", 1500, [2015, 2023], [3.0e5, 1.1e6]],
    ["TOYOTA", "HARRIER", "ZSU60W", ["Premium", "Elegance", "Progress"], "suv", 2000, [2014, 2020], [1.1e6, 2.8e6]],
    ["TOYOTA", "AQUA", "NHP10", ["S", "G", "Crossover"], "hatchback", 1500, [2013, 2021], [2.0e5, 9.0e5]],
    ["TOYOTA", "HILUX", "GUN125", ["Z", "X"], "pickup", 2400, [2017, 2024], [2.0e6, 4.5e6]],
    ["NISSAN", "NOTE", "E12", ["X", "e-Power X", "Medalist"], "hatchback", 1200, [2014, 2020], [1.5e5, 7.0e5]],
    ["NISSAN", "X-TRAIL", "NT32", ["20X", "20Xi", "Mode Premier"], "suv", 2000, [2014, 2021], [4.5e5, 1.9e6]],
    ["NISSAN", "CARAVAN", "VR2E26", ["Premium GX", "DX"], "van", 2500, [2013, 2023], [1.2e6, 3.6e6]],
    ["HONDA", "FIT", "GP5", ["Hybrid F", "Hybrid L", "13G"], "hatchback", 1500, [2014, 2020], [2.0e5, 8.5e5]],
    ["HONDA", "VEZEL", "RU3", ["Hybrid Z", "Hybrid X", "Touring"], "suv", 1500, [2015, 2021], [6.0e5, 1.8e6]],
    ["SUZUKI", "EVERY", "DA17V", ["PA", "Join"], "kei", 660, [2016, 2025], [2.5e5, 9.0e5]],
    ["DAIHATSU", "TANTO", "LA650S", ["Custom RS", "X"], "kei", 660, [2019, 2026], [6.5e5, 1.6e6]],
    ["MAZDA", "DEMIO", "DJ3FS", ["13S", "XD Touring"], "hatchback", 1300, [2015, 2019], [1.8e5, 6.5e5]],
    ["MAZDA", "CX-5", "KF2P", ["XD L Package", "20S"], "suv", 2200, [2017, 2023], [9.0e5, 2.6e6]],
    ["SUBARU", "FORESTER", "SJ5", ["2.0i-L", "S-Limited"], "suv", 2000, [2013, 2018], [3.0e5, 1.2e6]],
    ["MITSUBISHI FUSO", "CANTER", "FEB80", ["Wide Long", "Flat Deck"], "truck", 2990, [2012, 2022], [1.2e6, 4.0e6]],
    ["ISUZU", "ELF", "NPR85", ["Flat Deck", "Dump"], "truck", 2990, [2011, 2021], [9.0e5, 3.2e6]],
    ["LEXUS", "RX", "AGL20W", ["RX300", "RX300 F Sport"], "suv", 2000, [2016, 2022], [2.2e6, 5.2e6]],
    ["MERCEDES BENZ", "C-CLASS", "205040C", ["C200 Avantgarde"], "sedan", 1500, [2015, 2021], [8.0e5, 2.6e6]],
    ["TOYOTA", "CROWN", "ARS220", ["RS Advance", "S"], "sedan", 2000, [2018, 2022], [1.5e6, 3.6e6]],
  ];
  const HOUSES = ["USS Tokyo", "USS Nagoya", "USS Yokohama", "USS Osaka", "TAA Kinki", "JU Gifu", "CAA Tokyo", "HAA Kobe", "ARAI Bayside", "Honda Auction Tokyo", "JAA", "Bay Auc"];
  const COLORS = ["PEARL", "WHITE", "BLACK", "SILVER", "GREY", "BLUE", "RED", "BEIGE", "GREEN"];
  const SCORES = ["S", "6", "5", "4.5", "4.5", "4", "4", "4", "3.5", "3.5", "3", "R", "RA"];
  const EQUIP = ["AC PS PW", "AC PS PW AB ABS", "AC PS PW NAVI TV BACK CAMERA", "AC PS PW AW LEATHER SR", "AC PS PW ETC"];

  const today = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date()));
  const dayOffset = (d: number) => new Date(today.getTime() + d * 86400_000).toISOString().slice(0, 10);

  const header = ["ID", "LOT", "AUCTION", "AUCTION_DATE", "MARKA_NAME", "MODEL_NAME", "KUZOV", "GRADE", "YEAR", "MILEAGE",
    "ENG_V", "KPP", "FUEL", "COLOR", "BODY", "STEERING", "RATE", "INTERIOR", "START", "FINISH", "STATUS", "EQUIP", "IMAGES"];
  const lines = [header.join(",")];
  const q = (s: string | number) => {
    const t = String(s);
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };

  for (let i = 0; i < count; i++) {
    const [make, model, code, grades, body, cc, yr, pr] = pick(MODELS);
    const year = yr[0] + Math.floor(rnd() * (yr[1] - yr[0] + 1));
    const kmVal = Math.round(((today.getUTCFullYear() - year + 1) * (6000 + rnd() * 11000)) / 1000) * 1000 + Math.round(rnd() * 900);
    const score = pick(SCORES);
    const age = (year - yr[0]) / Math.max(1, yr[1] - yr[0]);
    const start = Math.round((pr[0] + (pr[1] - pr[0]) * (0.25 + 0.6 * age + rnd() * 0.15)) / 10000) * 10000;
    const offset = Math.floor(rnd() * 28) - 20; // 20 days of results, a week ahead
    const date = dayOffset(offset);
    const past = offset < 0;
    const sold = past && rnd() < 0.72;
    const finish = sold ? Math.round((start * (1.05 + rnd() * 0.35)) / 1000) * 1000 : "";
    const trans = body === "truck" && rnd() < 0.6 ? "MT" : rnd() < 0.1 ? "MT" : "AT";
    const fuel = (body === "van" || body === "truck" || body === "pickup") && rnd() < 0.7 ? "Diesel" : /Hybrid|e-Power/.test(grades[0]) ? "Hybrid" : "Petrol";
    lines.push([
      `S${100000 + i}`, 10000 + Math.floor(rnd() * 89999), pick(HOUSES), date, make, model, `${code}-${100000 + Math.floor(rnd() * 899999)}`,
      pick(grades), year, kmVal, cc, trans, fuel, pick(COLORS), body, make === "MERCEDES BENZ" ? "LHD" : "RHD", score,
      pick(["A", "B", "B", "C"]), start, finish, past ? (sold ? "sold" : "not sold") : "", pick(EQUIP), "",
    ].map(q).join(","));
  }
  return lines.join("\n") + "\n";
}
