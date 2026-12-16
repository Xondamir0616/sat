"""Exercise the integrated diagnostic → review → practice routes in Chromium."""
import os
import shutil
import threading
import tempfile
from browser_smoke import create, sync_playwright, expect

STATE = """async () => {const {openStore}=await import('/js/core/db.js');
  return await(await openStore(()=>{}))();}"""

def baseline(page, url):
    page.goto(url + '#/exam')
    repeat = page.get_by_role('button', name='Choose another module')
    begin = page.get_by_role('button', name='Start Math baseline', exact=True)
    expect(repeat.or_(begin)).to_be_visible()
    if repeat.is_visible():
        repeat.click()
    begin.click()
    for n in range(1, 3):
        expect(page.get_by_text(f'Module {n} · Question 1', exact=True)).to_be_visible()
        page.get_by_role('button', name='Question 1 of 22').click()
        page.get_by_role('button', name='Submit module').click()
        if n == 1:
            expect(page.get_by_role('heading', name='Module complete')).to_be_visible()
            page.get_by_role('button', name='Begin next module').click()
    expect(page.get_by_role('heading', name='Math baseline breakdown')).to_be_visible()

def check(browser, url):
    ctx = browser.new_context(viewport={'width': 1280, 'height': 800})
    page = ctx.new_page()
    page.set_default_timeout(7000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('dialog', lambda dialog: dialog.accept())
    baseline(page, url)
    expect(page.get_by_role('heading', name='What to practice next')).to_be_visible()
    card = page.locator('details.card').first
    card.locator('summary').first.click()
    cause = page.get_by_label('Cause for question 1', exact=True)
    cause.select_option('calculation')
    expect(card.get_by_text('Cause saved.', exact=True)).to_be_visible()
    page.reload()
    page.locator('details.card').first.locator('summary').first.click()
    expect(cause).to_have_value('calculation')
    before = {a['questionId'] for a in page.evaluate(STATE)['attempts']}
    # Seed a small synthetic library for an exact-skill availability test, independent of baseline shuffle.
    page.evaluate("""async () => {
      const {openStore}=await import('/js/core/db.js');
      const {mathReviewTopics}=await import('/js/core/math-exam-review.js');
      const store=await openStore(()=>{});
      await store(s=>{
        const q=s.exam.modules.flatMap(m=>m.questions);
        const top=mathReviewTopics(q.map(q=>({q, response:''})))[0];
        const example=q.find(q=>q.skill===top.skill && q.domain===top.domain);
        for(let i=0;i<3;i++) s.imported.push({...example, id:'qa-followup-'+i});
      });
    }""")
    page.get_by_role('button', name='Practice up to 3 unseen questions', exact=True).click()
    expect(page).to_have_url(url + '#/session')
    followup = page.evaluate(STATE)['session']['questions']
    assert len(followup) == 3 and all(q['id'] not in before for q in followup)
    baseline(page, url)
    page.goto(url + '#/analytics')
    history = page.locator('.card').filter(has=page.get_by_role('heading', name='Math baseline history'))
    expect(history.locator('summary')).to_have_count(2)
    expect(history.get_by_text('No earlier recorded attempt:', exact=False).first).to_be_visible()
    expect(history.get_by_text('Previously attempted:', exact=False).first).to_be_visible()
    expect(history.get_by_text('0/44 correct · 44 skipped', exact=False).first).to_be_visible()
    page.goto(url + '#/diagnostic')
    page.get_by_role('button', name='Check my Reading and Writing domains', exact=True).click()
    expect(page).to_have_url(url + '#/session')
    for i in range(8):
        # Choose a known wrong answer through the page, so the evidence review is exercised.
        q = page.evaluate(STATE)['session']['questions'][i]
        pick = next(j for j, o in enumerate(q['options']) if o['id'] != q['correctOptionId'])
        page.get_by_role('radio').nth(pick).check()
        page.get_by_role('button', name='Next question' if i < 7 else 'Finish set', exact=True).click()
    expect(page.get_by_role('heading', name='Results by domain')).to_be_visible()
    expect(page.get_by_text('Information and Ideas · 0 / 2', exact=True)).to_be_visible()
    expect(page.get_by_role('heading', name='Why this option did not work').first).to_be_visible()
    expect(page.get_by_text('What rules it out:', exact=False).first).to_be_visible()
    assert not errors, errors
    ctx.close()

if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as library, create(0) as server, sync_playwright() as p:
        os.environ['SAT_LIBRARY_DIR'] = library
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium')) as browser:
                check(browser, f'http://127.0.0.1:{server.server_port}/')
        finally:
            server.shutdown()
            thread.join()
    print('Integrated Math review, baseline history and Reading & Writing diagnostic passed.')
