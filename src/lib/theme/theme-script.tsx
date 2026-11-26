import { BRAND } from "@/config/brand";

/**
 * Runs before first paint (server-rendered inline script) so the saved theme,
 * sidebar state and motion preference apply without a flash. Keys must match
 * the prefs in src/lib/prefs.ts. The request nonce comes from the root layout.
 */
export function ThemeScript({ nonce }: { nonce?: string }) {
  const ns = JSON.stringify(`${BRAND.storageNamespace}:`);
  const code = `(function(){try{var d=document.documentElement,s=window.localStorage,n=${ns};var t=s.getItem(n+"theme")||"system";var k=t==="dark"||(t==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);d.classList.toggle("dark",k);d.style.colorScheme=k?"dark":"light";if(s.getItem(n+"sidebar")==="collapsed")d.setAttribute("data-sidebar","collapsed");if(s.getItem(n+"motion")==="reduced")d.setAttribute("data-motion","reduced")}catch(e){}})();`;
  return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: code }} />;
}
