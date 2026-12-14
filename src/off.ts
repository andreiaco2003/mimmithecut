/* Open Food Facts: database pubblico di prodotti confezionati. Dal telefono si può interrogare. */
export async function lookupOFF(code: string): Promise<{ name: string; kcal: number; p: number; c: number; f: number; salt: number | null } | null> {
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,nutriments`, {
      headers: { "User-Agent": "DiarioCUT/1.0 (uso personale)" },
    });
    if (!r.ok) return null;
    const j = await r.json();
    if (j.status !== 1 || !j.product) return null;
    const n = j.product.nutriments || {};
    const kcal = n["energy-kcal_100g"] ?? (n["energy_100g"] != null ? n["energy_100g"] / 4.184 : null);
    if (kcal == null) return null;
    const name = [j.product.product_name, j.product.brands].filter(Boolean).join(" – ");
    const saltRaw = n["salt_100g"] ?? (n["sodium_100g"] != null ? Number(n["sodium_100g"]) * 2.5 : null);
    return {
      salt: saltRaw != null && isFinite(Number(saltRaw)) ? Number(saltRaw) : null,
      name, kcal: Number(kcal),
      p: Number(n["proteins_100g"] ?? 0), c: Number(n["carbohydrates_100g"] ?? 0), f: Number(n["fat_100g"] ?? 0),
    };
  } catch { return null; }
}
