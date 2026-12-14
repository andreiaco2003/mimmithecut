/* Sul sito la chiave Anthropic resta in questo browser (localStorage). */
export const getItemAsync = async (k: string) => { try { return localStorage.getItem("sec_" + k); } catch { return null; } };
export const setItemAsync = async (k: string, v: string) => { try { localStorage.setItem("sec_" + k, v); } catch {} };
export const deleteItemAsync = async (k: string) => { try { localStorage.removeItem("sec_" + k); } catch {} };
