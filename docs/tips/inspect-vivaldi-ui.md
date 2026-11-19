# Inspect Vivaldi's UI with DevTools

Vivaldi's UI is a web page, so you can inspect it like one, which is what you need for writing CSS and JS mods.

1. Open `vivaldi://flags/#debug-packed-apps` and set it to **Enabled**. Restart.
2. Open `vivaldi://inspect/#apps` and click **inspect** under *Vivaldi*. Or right-click the UI and choose **Inspect**.

You get full DevTools for `window.html`: the Elements panel for selectors, and the Console for prototyping a JS mod before saving it.
