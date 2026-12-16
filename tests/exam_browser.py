"""Exercise the full-screen module, PDF authoring and short rehearsal in Chromium."""
from browser_smoke import create, sync_playwright, expect
from pathlib import Path
import os
import shutil
import threading

def check(browser,url):
    ctx=browser.new_context(viewport={'width':1366,'height':768})
    page=ctx.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:d.accept())
    page.goto(url)
    page.get_by_role('link',name='Exam mode',exact=True).click()
    page.get_by_label('Exam section').select_option('Math')
    page.get_by_label('Module length').select_option('22')
    page.get_by_role('button',name='Start module',exact=True).click()
    expect(page.locator('.examRoom')).to_be_visible()
    assert page.evaluate('Boolean(document.fullscreenElement)')
    expect(page.locator('aside')).to_be_hidden()
    assert not page.get_by_text('Ask local AI',exact=True).count()
    page.get_by_role('button',name='Mark for review',exact=False).click()
    expect(page.get_by_role('button',name='Marked',exact=False)).to_be_visible()
    if page.get_by_role('radio').count():
        page.get_by_role('radio').first.check()
    else:
        page.get_by_label('Your numeric answer').fill('7')
    page.reload()
    expect(page.locator('.examRoom')).to_be_visible()
    expect(page.get_by_role('button',name='Marked',exact=False)).to_be_visible()
    if page.get_by_role('radio').count():
        expect(page.get_by_role('radio').first).to_be_checked()
    else:
        expect(page.get_by_label('Your numeric answer')).to_have_value('7')
    page.get_by_role('button',name='Hide timer').click()
    expect(page.locator('.examClock')).to_have_text('Hidden')
    page.get_by_role('button',name='Next',exact=True).click()
    page.get_by_role('button',name='Question 2 of 22').click()
    expect(page.get_by_role('dialog')).to_contain_text('21 unanswered · 1 marked')
    page.get_by_role('button',name='Question 1, marked, answered',exact=True).click()
    expect(page.locator(".examNav")).to_be_hidden()
    page.get_by_role('button',name='Question 1 of 22').click()
    page.get_by_role('button',name='Submit module').click()
    expect(page.get_by_role('heading',name='Exam results')).to_be_visible()
    page.get_by_role('button',name='Choose another module').click()
    page.get_by_role('button',name='Start short rehearsal').click()
    for module in range(4):
        expect(page.get_by_text('Module '+str(module+1)+' · Question 1',exact=True)).to_be_visible()
        page.get_by_role('button',name='Question 1 of 5').click()
        page.get_by_role('button',name='Submit module').click()
        if module<3:
            page.get_by_role('button',name='Begin next module').click()
    expect(page.get_by_role('heading',name='Exam results')).to_be_visible()
    expect(page.get_by_text('0 correct across 20 questions.')).to_be_visible()
    page.get_by_role('button',name='Choose another module').click()
    baseline=page.get_by_role('button',name='Start Math baseline',exact=True)
    expect(baseline).to_be_enabled()
    baseline.click()
    for module in range(2):
        expect(page.get_by_text('Module '+str(module+1)+' · Question 1',exact=True)).to_be_visible()
        assert float(page.evaluate("""async()=>{const {openStore}=await import('/js/core/db.js');
          const e=(await(await openStore(()=>{}))()).exam, m=e.modules.at(-1);
          return m.deadline-m.started;}"""))==2100000
        page.get_by_role('button',name='Question 1 of 22').click()
        page.get_by_role('button',name='Submit module').click()
        if module==0:
            expect(page.get_by_role("heading",name="Module complete")).to_be_visible()
            page.reload()
            page.get_by_role('button',name='Begin next module').click()
    expect(page.get_by_role('heading',name='Math baseline breakdown')).to_be_visible()
    expect(page.get_by_text('0 correct across 44 questions.')).to_be_visible()
    expect(page.get_by_text('Geometry and Trigonometry: 0/7')).to_be_visible()
    result_card=page.locator('details.card').first
    result_card.locator('summary').first.click()
    result_card.get_by_text('A different example for this skill',exact=True).click()
    guide=result_card.locator('details').filter(has_text='A different example for this skill').first
    expect(guide.get_by_text('Hint',exact=True)).to_be_visible()
    assert not guide.locator('ol').is_visible(), 'The worked solution must start hidden'
    guide.get_by_text('Hint',exact=True).click()
    assert not guide.locator('ol').is_visible(), 'Opening the hint must not reveal the solution'
    guide.get_by_text('Show solution',exact=True).click()
    expect(guide.locator('ol > li')).to_have_count(3)
    page.goto(url+'#/settings')
    page.get_by_label('Explanation language').select_option('ru')
    page.goto(url+'#/trainer?skill=Linear%20equations%20in%20one%20variable')
    expect(page.get_by_role('heading',name='Другой пример по этому навыку')).to_be_visible()
    page.get_by_text('Показать решение',exact=True).click()
    expect(page.locator('.lesson ol > li')).to_have_count(3)
    page.goto(url+'#/bank')
    page.get_by_text('Add a question from text or PDF',exact=True).click()
    source=ctx.new_page()
    source.set_content('<p>What is 5 plus 8?</p>')
    pdf=source.pdf()
    source.close()
    page.get_by_label('Choose a text PDF').set_input_files(dict(name='example.pdf',mimeType='application/pdf',buffer=pdf))
    expect(page.get_by_label('Source text')).to_have_value('What is 5 plus 8?')
    page.get_by_role('button',name='Use selected question text').click()
    expect(page.get_by_label('Question',exact=True)).to_have_value('What is 5 plus 8?')
    page.get_by_label('Source title').fill('My original arithmetic worksheet')
    page.get_by_label('Domain',exact=True).first.select_option('Algebra')
    page.get_by_label('Question format').select_option('Numeric response')
    page.get_by_label('Correct number or fraction').fill('13')
    page.get_by_label('Answer explanation').fill('Adding five to eight gives thirteen.')
    page.get_by_role('button',name='Save question to bank').click()
    expect(page.get_by_role('status')).to_have_text('Question added to your practice bank.')
    page.get_by_role('button',name='Practice saved question').click()
    expect(page.get_by_role('heading',name='What is 5 plus 8?')).to_be_visible()
    page.reload()
    data=page.evaluate("""async()=>{const {openStore}=await import('/js/core/db.js');return await(await openStore(()=>{}))();}""")
    assert data['imported'][-1]['acceptedResponses']==['13']
    assert len([a for a in data['attempts'] if a['mode']=='exam'])==86
    assert not errors,errors
    ctx.close()

if __name__=='__main__':
    with create(0) as server,sync_playwright() as p:
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        try:
            with p.chromium.launch(executable_path=(os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'))) as b:
                check(b,f'http://127.0.0.1:{server.server_port}/')
        finally:
            server.shutdown();thread.join()
    print('Exam and question-authoring browser checks passed.')
