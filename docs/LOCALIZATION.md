# IdeaPress language settings

The panel offers 21 languages on the sign-in page, public help and workspace sidebar. It saves the selection in the browser. A link with `?lang=es` opens one visit in Spanish. Persian, Arabic and Urdu use right-to-left layouts. The panel defaults to Persian.

The choices cover sign-in controls, navigation, section names and common approval controls. The help center, connection instructions and detailed approval messages use English when a translation is unavailable. Some specialist screens and diagnostics still display Persian.

Download the ChatGPT/Codex ZIP after choosing a language in the panel. The generated package uses a localized description and starter prompts. For CLI exports set `IDEAPRESS_LOCALE` before running `npm run package:chatgpt`. The approval card reads the MCP host locale and lets the user select another language. The selection applies to display only. It cannot change the site, proposed operation, approval or backup confirmation.

WordPress Bridge uses the account’s WordPress administration language. Use **Users → Profile → Language** to choose a language installed on the site. The ZIP contains translation catalogs for the connection form, scope labels and the snippets menu. The Persian catalog also includes the full connection authorization screen. Other Bridge messages default to English when a translation is unavailable.

Only IdeaPress interface text is localized. WordPress posts, pages, media descriptions and site data keep their original text.

To extend translations, use the named message keys in `public/locale-data.js` and the WordPress gettext domain `ideapress` in `plugin/ideapress/languages/`. Keep programmatic values, identifiers and permission decisions independent of display text.
