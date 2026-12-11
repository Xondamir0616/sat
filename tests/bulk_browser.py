"""Clean Chromium workflow for migration, bulk review, practice, disable and remove."""

import json
import os
import shutil
import tempfile
import threading
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from bulk_tests import question, synthetic_pdf
from server import create


def exercise(browser, url, tmp):
    ctx = browser.new_context(accept_downloads=True)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url + "data/taxonomy.json")
    page.evaluate("""async()=>{
       const {initial,makeSession,record,key}=await import('/js/core/model.js');
       const q=(await(await fetch('/data/questions.json')).json()).questions[0];
       const s=initial();s.imported.push({...q,version:9});s.marks.push(key(q));
       s.session=makeSession([q],'practice','old-session',Date.now());record(s,s.session,0,Date.now());s.session.done=true;
       const req=indexedDB.open('sat-training-lab',1);
       await new Promise((resolve,reject)=>{
         req.onupgradeneeded=()=>req.result.createObjectStore('profile');
         req.onsuccess=()=>{const db=req.result,tx=db.transaction('profile','readwrite');tx.objectStore('profile').put(s,'local');tx.oncomplete=()=>{db.close();resolve()};tx.onerror=reject;};
       });
    }""")
    page.goto(url + "#/imports")
    expect(page.get_by_role("heading", name="Import Center")).to_be_visible()
    state = """async()=>{const {openStore}=await import('/js/core/db.js');return await(await openStore(()=>{}))();}"""
    migrated = page.evaluate(state)
    assert (
        len(migrated["attempts"]) == 1
        and migrated["imported"][0]["version"] == 9
        and migrated["marks"]
        and migrated["session"]["done"]
    )
    pack = {"schemaVersion": 1, "questions": [dict(question(622), sourcePages=[1]), dict(question(623), difficulty="hard")]}
    job = "bank-test.json"
    page.locator("input[type=file]").set_input_files(
        dict(name=job, mimeType="application/json", buffer=json.dumps(pack).encode())
    )
    page.get_by_role("button", name="Preview questions").click()
    expect(page.get_by_text("Add 622 and 1.", exact=True)).to_be_visible()
    page.get_by_role("button", name="Confirm eligible questions").click()
    expect(page.get_by_text(job + " · 2")).to_be_visible()
    page.get_by_role("link", name="Practice this collection").click()
    expect(page.get_by_label("Source", exact=True).locator("option:checked")).to_have_text(job)
    expect(page.get_by_label("Mode", exact=True)).to_have_value("smart")
    page.locator(".filterPanel").get_by_label("Difficulty", exact=True).select_option("easy")
    expect(page.get_by_label("Set size")).to_have_value("1")
    page.get_by_role("button", name="Start set").click()
    expect(page.get_by_role("heading", name="Add 622 and 1.")).to_be_visible()
    page.get_by_role("button", name="Show hint").click()
    page.get_by_label("Numeric response", exact=False).fill("-623")
    page.get_by_role("button", name="Check answer").click()
    expect(page.get_by_text("opposite sign", exact=False)).to_be_visible()
    expect(page.get_by_text("View original worked solution")).to_have_count(0)
    page.get_by_label("Where did you get stuck?").select_option("calculation")
    page.get_by_role("button", name="Finish set").click()
    page.get_by_role("link", name="Practice Linear functions · easy").click()
    expect(page.get_by_label("Source", exact=True).locator("option:checked")).to_have_text(job)
    expect(page.locator(".filterPanel").get_by_label("Difficulty", exact=True)).to_have_value("easy")
    page.goto(url + "#/errors")
    error = page.locator(".card").filter(has=page.get_by_role("heading", name="Add 622 and 1."))
    expect(error.get_by_label("Cause")).to_have_value("calculation")
    page.goto(url + "#/imports")
    page.get_by_role("button", name="Disable collection").click()
    expect(page.get_by_role("button", name="Enable collection")).to_be_visible()
    page.on("dialog", lambda dialog: dialog.accept())
    page.get_by_role("button", name="Remove source").click()
    expect(page.get_by_role("button", name="Remove source")).to_have_count(0)
    stored = page.evaluate(state)
    assert stored["attempts"][-1]["question"]["stem"] == "Add 622 and 1."
    page.goto(url + "#/settings")
    with page.expect_download() as dl:
        page.get_by_role("button", name="Export progress").click()
    page.get_by_text("Restore or erase progress", exact=True).click()
    page.get_by_label("Restore profile backup").set_input_files(
        dict(
            name="large-profile.json",
            mimeType="application/json",
            buffer=Path(dl.value.path()).read_bytes(),
        )
    )
    page.get_by_role("button", name="Confirm import").click()
    expect(page.get_by_role("status")).to_have_text("Import complete.")
    page.goto(url + "#/imports")
    path = tmp / "graph.pdf"
    synthetic_pdf(
        path,
        [
            [
                "Question ID: graph-42",
                "Section: Math",
                "Domain: Algebra",
                "Skill: Linear functions",
                "Difficulty: easy",
                "Question: Read the graph.",
                "[vector]",
                "[table]",
                "[formula]",
                "Correct Answer: 4",
            ]
        ],
    )
    page.locator("input[type=file]").set_input_files(path)
    page.get_by_role("button", name="Preview questions").click()
    page.get_by_text("Review or edit question").click()
    page.get_by_label("Image description").fill("Two line segments")
    if shutil.which("pdftoppm"):
        page.get_by_role("button", name="View original page").click()
        if shutil.which("tesseract"):
            page.get_by_role("button", name="Read this page with local OCR").click()
            expect(page.get_by_label("OCR transcription")).to_be_visible(timeout=30000)
        canvas = page.locator("canvas.sourcePage")
        expect(canvas).to_be_visible()
        b = canvas.bounding_box()
        canvas.scroll_into_view_if_needed()
        b = canvas.bounding_box()
        page.mouse.move(b["x"] + 15, b["y"] + b["height"] * 0.48)
        page.mouse.down()
        page.mouse.move(
            b["x"] + b["width"] * 0.25, b["y"] + b["height"] * 0.62, steps=6
        )
        page.mouse.up()
        page.get_by_role("button", name="Attach selected crop").click()
        expect(page.get_by_text("Crop attached to this draft.")).to_be_visible()
    page.get_by_label("I checked the wording", exact=False).check()
    page.get_by_role("button", name="Save verified draft").click()
    expect(page.get_by_text("#1 · New", exact=False)).to_be_visible()
    page.get_by_role("button", name="Confirm eligible questions").click()
    expect(page.get_by_text("graph.pdf · 1")).to_be_visible()
    page.goto(url + "#/bank")
    page.get_by_label("Source", exact=True).select_option(label="graph.pdf")
    page.get_by_label("Set size").fill("1")
    page.get_by_role("button", name="Start set").click()
    expect(page.get_by_role("heading", name="Read the graph.")).to_be_visible()
    if shutil.which("pdftoppm"):
        expect(page.get_by_role("img", name="Two line segments")).to_be_visible()
        loaded = page.get_by_role("img", name="Two line segments").evaluate("""async img=>{
          await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
          const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const rgba=ctx.getImageData(0,0,c.width,c.height).data;
          return c.width<1600 && c.height<1000 && rgba.some((v,i)=>i%4!==3 && v<180);
        }""")
        assert loaded, "Expected a nonempty cropped diagram"
        expect(page.get_by_text("View original worked solution")).to_have_count(0)
        page.get_by_label("Numeric response", exact=False).fill("4")
        page.get_by_role("button", name="Check answer").click()
        page.get_by_text("View original worked solution").click()
        original = page.get_by_role("img", name="Original question and worked solution on page 1")
        expect(original).to_be_visible()
        assert original.evaluate("async img=>{await img.decode(); return img.naturalWidth>0}")
        page.get_by_role("button", name="Finish set").click()
        page.get_by_role("button", name="Choose another set").click()
        expect(page.get_by_label("Source", exact=True).locator("option:checked")).to_have_text("graph.pdf")
        page.get_by_label("Mode", exact=True).select_option("timed")
        page.get_by_role("button", name="Start set").click()
        expect(page.get_by_role("heading", name="Read the graph.")).to_be_visible()
        expect(page.get_by_role("button", name="Show hint")).to_have_count(0)
        expect(page.get_by_text("View original worked solution")).to_have_count(0)
        page.get_by_label("Numeric response", exact=False).fill("4")
        page.get_by_role("button", name="Finish set").click()
        expect(page.get_by_text("View original worked solution")).to_be_visible()
    page.goto(url + "#/imports")
    expect(page.get_by_role("button", name="Preview questions")).to_have_count(1)
    page.get_by_role("button", name="Reprocess saved PDF").click()
    expect(page.get_by_role("button", name="Preview questions")).to_have_count(2)
    expect(page.get_by_text("graph.pdf · 1", exact=True)).to_be_visible()
    page.get_by_role("button", name="Preview questions").first.click()
    expect(page.get_by_text("#1 · Needs Review", exact=False)).to_be_visible()
    page.get_by_text("Why questions need review",exact=True).click()
    expect(page.get_by_role("listitem").filter(has_text="1 · Verify original notation")).to_be_visible()
    assert not errors, errors
    ctx.close()


def exercise_reading(browser, url, tmp):
    if not (shutil.which("pdftoppm") and shutil.which("pdftotext")):
        return
    with browser.new_context(viewport={"width": 390, "height": 844}) as ctx:
        page = ctx.new_page()
        pdf = tmp / "reading.pdf"
        synthetic_pdf(pdf, [[
            "Question ID: paired-texts",
            "Assessment Test Domain Skill Difficulty",
            "SAT Reading and Writing Craft and Structure Cross-Text Connections Medium",
            "Question", "Text 1", "The buds opened in April.", "Text 2", "This year's buds opened in March.",
            "Which change do the texts describe?", "Answer",
            "A. Timing", "B. Color", "C. Location", "D. Size",
            "Correct Answer: A", "Rationale",
            "Choice A is the best answer because the dates differ.",
            "Choice B is incorrect because neither writer mentions color.",
        ]])
        page.goto(url + "#/imports")
        page.locator("input[type=file]").set_input_files(pdf)
        page.get_by_role("button",name="Preview questions").click()
        page.get_by_role("button",name="Confirm eligible questions").click()
        page.get_by_role("link",name="Practice this collection").click()
        page.get_by_role("link",name="Check my Reading and Writing domains").click()
        page.get_by_role("button",name="Begin diagnostic").click()
        expect(page.get_by_role("heading", name="Which change do the texts describe?")).to_be_visible()
        page.get_by_text("Read passage as text").click()
        expect(page.locator(".readingSession .reading")).to_contain_text("Text 2")
        page.get_by_role("button",name="Enlarge original question").click()
        dialog = page.get_by_role("dialog")
        expect(dialog.get_by_role("img")).to_be_visible()
        dialog.get_by_role("button",name="Close").click()
        expect(page.get_by_text("View original worked solution")).to_have_count(0)
        page.get_by_role("radio",name="B Color").check()
        page.get_by_role("button",name="Finish set").click()
        expect(page.get_by_text("Craft and Structure · 0 / 1")).to_be_visible()
        expect(page.get_by_text("Choice B is incorrect because neither writer mentions color.", exact=True)).to_be_visible()
        expect(page.get_by_text("Choice A is the best answer because the dates differ.", exact=True)).to_be_visible()
        page.get_by_role("link",name="Practice Craft and Structure", exact=True).click()
        expect(page.locator(".filterPanel").get_by_label("Domain")).to_have_value("Craft and Structure")
        expect(page.get_by_label("Source",exact=True).locator("option:checked")).to_have_text("reading.pdf")


if __name__ == "__main__":
    with (
        tempfile.TemporaryDirectory() as folder,
        sync_playwright() as p,
        create(0) as server,
    ):
        os.environ["SAT_LIBRARY_DIR"] = folder
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with p.chromium.launch(executable_path=shutil.which("chromium")) as browser:
                exercise(
                    browser, f"http://127.0.0.1:{server.server_port}/", Path(folder)
                )
                exercise_reading(browser, f"http://127.0.0.1:{server.server_port}/", Path(folder))
        finally:
            server.shutdown()
    print("Migration, publication, practice, history, crop and restore passed.")
