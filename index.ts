import { registerRootComponent } from "expo";
import { Alert, Platform } from "react-native";
import App from "./App";

/* Sul sito: Alert.alert non fa nulla di suo, lo sostituisco con le finestre del browser; ; schermo intero. */
if (Platform.OS === "web" && typeof document !== "undefined") {
  (Alert as any).alert = (title: string, msg?: string, buttons?: any[]) => {
    const text = [title, msg].filter(Boolean).join("\n\n");
    if (!buttons || buttons.length < 2) { window.alert(text); buttons?.[0]?.onPress?.(); return; }
    const cancel = buttons.find(b => b.style === "cancel"), act = buttons.find(b => b.style !== "cancel");
    (window.confirm(text) ? act : cancel)?.onPress?.();
  };
  const st = document.createElement("style");
  st.textContent = "body{background:#faf5f4} @media(prefers-color-scheme:dark){body{background:#150f10}} @media(min-width:900px){[role=dialog]>div>div{background:rgba(40,20,26,.45)} [role=dialog]>div>div>div{max-width:820px;margin:0 auto;width:100%;background:#faf5f4;box-shadow:0 0 50px rgba(0,0,0,.25)}} @media(min-width:900px) and (prefers-color-scheme:dark){[role=dialog]>div>div>div{background:#150f10}}";
  document.head.appendChild(st);
  const l = document.createElement("link"); l.rel = "icon"; l.href = "data:,"; document.head.appendChild(l);
}
registerRootComponent(App);
