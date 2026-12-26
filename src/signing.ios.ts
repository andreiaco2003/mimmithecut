import { File, Paths } from "expo-file-system";

/* Data di scadenza vera della firma. Sta nel profilo che Xcode mette dentro l'app: un file binario che contiene un pezzo di XML in chiaro.
   Conta il profilo e non il giorno di installazione, perché Xcode può riusarne uno creato giorni prima. */
export const canExpire = true;
export async function readSignExpiry(): Promise<Date | null> {
  try {
    const b = await new File(Paths.bundle, "embedded.mobileprovision").bytes();
    let t = "";
    for (let i = 0; i < b.length; i++) t += String.fromCharCode(b[i]);
    const m = /<key>ExpirationDate<\/key>\s*<date>([^<]+)<\/date>/.exec(t);
    const d = m ? new Date(m[1]) : null;
    return d && !isNaN(d.getTime()) ? d : null;
  } catch { return null; } // per esempio nel simulatore, che non ha un profilo
}
