"""Run against the local production Vite preview with no Firebase web configuration."""
from pathlib import Path
import os
import re
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[2] / "deployshield-frontend"
pages = re.findall(r"'([^']+)'", (root / "src/types.ts").read_text().split("export type AppPageId =")[1].split(";")[0])
origin = "http://127.0.0.1:4173"
with sync_playwright() as agent:
    browser = agent.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), args=['--no-sandbox','--disable-gpu'])
    page = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    for path, text in [("/", "BROKEN BUSINESS?"), ("/evaluate", "Judge evaluation"), ("/docs/", "Start here · Judges’ evaluation guide"), ("/privacy", "Information processed"), ("/terms", "Purpose and authorized use"), ("/acceptable-use","Use synthetic shoppers"), ("/does-not-exist","Page not found")]:
        page.goto(origin + path)
        page.get_by_text(text, exact=False).first.wait_for()
        assert not page.get_by_text("PROJECT CONTEXT", exact=True).count(), path
        print("PASS public", path)
    page.goto(origin)
    page.keyboard.press("Tab")
    assert page.evaluate("document.activeElement !== document.body")
    print("Mobile landing horizontal overflow (px)", page.evaluate("document.documentElement.scrollWidth - innerWidth"))
    for name in pages:
        page.goto(origin + "/app/" + name)
        page.wait_for_url("**/login?next=*")
        page.get_by_text("Connect Supabase to enable sign-in").wait_for()
    assert not errors, errors
    print("PASS",len(pages),"protected deep links, keyboard focus, zero uncaught page errors")
    browser.close()
