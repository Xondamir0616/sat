"""Optional real-browser checks. Uses a temporary Chromium profile."""
from pathlib import Path
import json
import shutil
import sys
import threading
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'server'))
from server import create

def exercise(browser, url):
    context=browser.new_context(accept_downloads=True)
    page=context.new_page()
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto(url)
    expect(page.get_by_role('heading',name='Study overview')).to_be_visible()
    def visit(route):
        page.goto(url+'#/'+route)
    visit('bank?section=Math')
    filters=page.locator('.filterPanel')
    filters.get_by_label('Difficulty').select_option('easy')
    page.get_by_role('button',name='Bookmark',exact=True).first.click()
    expect(page.get_by_role('button',name='Unbookmark',exact=True)).to_be_visible()
    expect(filters.get_by_label('Difficulty')).to_have_value('easy')
    filters.get_by_label('Status').select_option('Bookmarked')
    expect(page.locator('.bankRow')).to_have_count(1)
    page.get_by_role('button',name='Unbookmark',exact=True).click()
    expect(page.get_by_role('button',name='Start set')).to_be_disabled()
    visit('bank')
    expect(page.get_by_role('button',name='Start set')).to_be_enabled()
    page.get_by_label('Set size').fill('1')
    page.get_by_role('button',name='Start set').click()
    page.get_by_role('radio').first.check()
    page.reload()
    expect(page.get_by_role('radio').first).to_be_checked()
    page.get_by_role('button',name='Focus mode',exact=True).click()
    expect(page.locator('aside')).to_be_hidden()
    page.get_by_role('button',name='Skip',exact=True).click()
    expect(page.get_by_role('heading',name='Skipped')).to_be_visible()
    page.get_by_role('button',name='Finish set').click()
    expect(page.get_by_role('heading',name='Session results')).to_be_visible()
    expect(page.locator('aside')).to_be_visible()
    visit('errors')
    page.get_by_label('Your note').fill('Re-read the conclusion.')
    page.get_by_role('button',name='Save note').click()
    expect(page.get_by_role('status')).to_have_text('Note saved.')
    page.reload()
    expect(page.get_by_label('Your note')).to_have_value('Re-read the conclusion.')
    page.get_by_role('button',name='Practice again').click()
    page.get_by_role('radio').last.check()
    page.get_by_role('button',name='Check answer').click()
    expect(page.get_by_role('heading',name='Correct',exact=True)).to_be_visible()
    page.get_by_role('button',name='Finish set').click()
    visit('analytics')
    expect(page.get_by_text('1 independent attempts')).to_be_visible()
    visit('settings')
    with page.expect_download() as event:
        page.get_by_role('button',name='Export progress').click()
    data=json.loads(Path(event.value.path()).read_text())
    assert len(data['state']['attempts'])==2
    page.get_by_text('Restore or erase progress',exact=True).click()
    page.get_by_label('Restore profile backup').set_input_files(dict(name='profile.json',mimeType='application/json',buffer=json.dumps(data).encode()))
    page.get_by_role('button',name='Confirm import').click()
    expect(page.get_by_role('status')).to_have_text('Import complete.')
    page.get_by_text('Add more questions',exact=True).click()
    page.get_by_label('Import question pack').set_input_files(dict(name='broken.json',mimeType='application/json',buffer=b'{}'))
    expect(page.get_by_text('Expected a version 1 pack',exact=False)).to_be_visible()
    # Preview a new version, reject a duplicate and confirm the existing backup survives.
    pack=json.loads((Path(__file__).resolve().parents[1]/'web/data/questions.json').read_text())
    q=pack['questions'][0]
    q['version']+=1
    upload=dict(name='pack.json',mimeType='application/json',buffer=json.dumps({'schemaVersion':1,'questions':[q]}).encode())
    page.get_by_label('Import question pack').set_input_files(upload)
    page.get_by_role('button',name='Confirm import').click()
    page.get_by_text('Add more questions',exact=True).click()
    expect(page.get_by_label('Import question pack')).to_have_value('')
    page.get_by_label('Import question pack').set_input_files(upload)
    expect(page.get_by_text('Invalid or duplicate question version.')).to_be_visible()
    visit('trainer')
    expect(page.get_by_role('heading',name='Worked example')).to_be_visible()
    page.get_by_role('link',name='Math',exact=True).click()
    page.get_by_role('link',name='Linear functions',exact=True).click()
    expect(page.get_by_role('heading',name='Linear functions',exact=True)).to_be_visible()
    visit('planner')
    page.get_by_role('button',name='30 min',exact=True).click()
    expect(page.get_by_role('button',name='Start a 30-minute plan')).to_be_visible()
    page.get_by_role('button',name='Take today off').click()
    expect(page.get_by_role('heading',name='Rest day')).to_be_visible()
    page.get_by_role('button',name='Return to plan').click()
    visit('exam')
    page.get_by_role('button',name='Open timed practice').click()
    expect(page.get_by_label('Mode',exact=True)).to_have_value('timed')
    visit('diagnostic');page.get_by_label('Set size').fill('1')
    page.get_by_role('button',name='Begin diagnostic').click()
    expect(page.get_by_role('button',name='Show hint')).to_have_count(0)
    page.get_by_role('button',name='Finish set').click()
    expect(page.get_by_role('heading',name='Session results')).to_be_visible()
    visit('bank?mode=timed');page.get_by_label('Set size').fill('2')
    page.get_by_role('button',name='Start set').click()
    expect(page.get_by_role('button',name='Check answer')).to_have_count(0)
    # Model a browser sleeping through its deadline, then reopening.
    page.evaluate('''async()=>{const {openStore}=await import('/js/core/db.js');await(await openStore(()=>{}))(d=>{d.session.deadline=Date.now()-1;});}''')
    page.reload()
    expect(page.get_by_role('heading',name='Session results')).to_be_visible()
    page.reload()
    expect(page.get_by_text('0 correct across 2 questions.',exact=False)).to_be_visible()
    state=page.evaluate('''async()=>{const {openStore}=await import('/js/core/db.js');return await(await openStore(()=>{}))();}''')
    assert len([a for a in state['attempts'] if a['sessionId']==state['session']['id']])==2
    visit('dashboard');page.set_viewport_size({'width':360,'height':780})
    expect(page.get_by_role('heading',name='Study overview')).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.keyboard.press('Control+k')
    expect(page.get_by_role('dialog')).to_be_visible()
    page.keyboard.press('Escape')
    assert not errors,errors
    context.close()

if __name__=='__main__':
    with create(0) as server, sync_playwright() as p:
        thread=threading.Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:
            with p.chromium.launch(executable_path=shutil.which('chromium')) as browser:
                exercise(browser,f'http://127.0.0.1:{server.server_port}/')
        finally:
            server.shutdown();thread.join()
    print('Browser practice, review, backup, diagnostic and mobile checks passed.')
