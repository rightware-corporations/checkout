"""P0: actual application, disposable database only."""
import json
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base=os.environ.get("CHECKOUT_TEST_URL","http://127.0.0.1:3140")
evidence=os.environ.get("ORDERX_COMMERCIAL_EVIDENCE_DIR")
out=Path(evidence) if evidence else None
if out: out.mkdir(parents=True,exist_ok=True)
errors=[]

def track(page):
    page.on("console",lambda msg: errors.append({"kind":"console","text":msg.text}) if msg.type=="error" else None)
    page.on("pageerror",lambda error: errors.append({"kind":"pageerror","text":str(error)}))
    return page

def capture(page,name):
    page.wait_for_function("document.readyState === 'complete'")
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(150)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),name
    if out: page.screenshot(path=str(out/(name+".png")),full_page=True,caret="initial",animations="disabled")

def text(locator): return "".join(locator.inner_text().split())

def contrast_preview(page):
    button=page.get_by_role("button",name="Pré-visualizar checkout",exact=True)
    def luminance(rgb):
        values=[int(n)/255 for n in re.findall(r"\d+",rgb)[:3]]
        assert len(values)==3,rgb
        return sum((v/12.92 if v<=0.04045 else ((v+0.055)/1.055)**2.4)*w for v,w in zip(values,(0.2126,0.7152,0.0722)))
    def check(state):
        style=button.evaluate("e=>{const s=getComputedStyle(e);return {fg:s.color,bg:s.backgroundColor,border:s.borderTopColor,width:s.borderTopWidth,height:e.getBoundingClientRect().height}}")
        a,b=sorted((luminance(style["fg"]),luminance(style["bg"])))
        assert (b+0.05)/(a+0.05)>=4.5,(state,style)
        assert float(style["width"].removesuffix("px"))>=1 and style["height"]>=44,(state,style)
    check("normal")
    button.hover();check("hover")
    page.mouse.move(0,0)


try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
        seller=track(browser.new_page(viewport={"width":1440,"height":900}))
        seller.goto(base+"/gestao")
        seller.get_by_label("Palavra-passe").fill(os.environ["SELLER_PASSWORD"])
        seller.get_by_role("button",name="Entrar",exact=True).click()
        expect(seller.get_by_role("heading",name="Visão geral de vendas",exact=True)).to_be_visible()
        seller.goto(base+"/gestao/publicar")
        contrast_preview(seller)
        seller.goto(base+"/gestao/produtos/novo")
        seller.get_by_label("Nome do produto").fill("Creme P0 QA")
        seller.get_by_label("Descrição (opcional)").fill("Produto fictício de validação")
        seller.get_by_label("Preço base (MT)").fill("999")
        seller.get_by_role("button",name="Guardar produto").click()
        expect(seller.get_by_role("heading",name="Creme P0 QA",exact=True)).to_be_visible()
        detail=seller.url
        seller.get_by_role("link",name="Criar checkout",exact=True).click()
        expect(seller.get_by_role("heading",name="2. Configurar oferta")).to_be_visible()
        seller.get_by_label("Entrega fixa (MT)").fill("100")
        for w in (390,820,1440):
            seller.set_viewport_size({"width":w,"height":900})
            contrast_preview(seller)
            capture(seller,f"C03a-{w}")
        observer_context=browser.new_context(storage_state=seller.context.storage_state(),viewport={"width":1440,"height":900})
        observer=track(observer_context.new_page())
        observer.goto(base+"/gestao/checkouts")
        before=observer.locator("[data-checkout]").count()
        seller.get_by_role("button",name="Pré-visualizar checkout").click()
        preview=seller.locator('section[aria-label="Prévia do checkout"]')
        preview.get_by_label("Quantidade da prévia").select_option("2")
        assert text(preview.locator("strong"))=="Total2098,00MT"
        capture(seller,"C03c-1440")
        observer.reload();assert observer.locator("[data-checkout]").count()==before
        observer_context.close()
        seller.get_by_role("button",name="Publicar link",exact=True).click()
        expect(seller).to_have_url(re.compile(r"/gestao/checkouts\?publicado=[0-9a-f]{18}$"))
        slug1=seller.url.split("publicado=")[1]
        expect(seller.locator("[data-checkout]")).to_have_count(before+1)
        seller.goto(detail);seller.get_by_role("link",name="Criar checkout",exact=True).click()
        seller.get_by_label("Preço por unidade (MT)").fill("1200")
        seller.get_by_label("Entrega fixa (MT)").fill("50")
        seller.get_by_label("Quantidade máxima").fill("3")
        seller.get_by_role("button",name="Publicar link",exact=True).click()
        expect(seller).to_have_url(re.compile(r"/gestao/checkouts\?publicado=[0-9a-f]{18}$"))
        slug2=seller.url.split("publicado=")[1];assert slug1!=slug2
        expect(seller.locator("[data-checkout]")).to_have_count(before+2)
        capture(seller,"C03-1440")
        seller.goto(detail)
        expect(seller.get_by_role("link",name="Abrir checkout")).to_have_count(2)
        seller.get_by_role("link",name="Editar produto").click()
        seller.get_by_label("Nome do produto").fill("Ficha P0 actualizada")
        seller.get_by_label("Preço base (MT)").fill("1500")
        seller.get_by_role("button",name="Guardar produto").click()
        expect(seller.get_by_role("heading",name="Ficha P0 actualizada",exact=True)).to_be_visible()
        guest=track(browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True))
        guest.goto(base+"/gestao/checkouts/novo");expect(guest.get_by_label("Palavra-passe")).to_be_visible()
        guest.goto(base+"/c/"+slug2);expect(guest.get_by_role("heading",name="Creme P0 QA",exact=True)).to_be_visible()
        guest.get_by_label("Quantidade").select_option("3");assert text(guest.locator("strong[aria-live]"))=="Total3650,00MT"
        guest.goto(base+"/c/"+slug1);expect(guest.get_by_role("heading",name="Creme P0 QA",exact=True)).to_be_visible()
        guest.get_by_label("Quantidade").select_option("2");assert text(guest.locator("strong[aria-live]"))=="Total2098,00MT"
        capture(guest,"D01-390")
        for key,value in {"name":"Cliente P0 QA","phone":"841234567","province":"Maputo","city":"Matola","address":"Rua fictícia"}.items(): guest.locator(f'[name="{key}"]').fill(value)
        guest.get_by_role("button",name="Encomendar agora").click()
        expect(guest.get_by_role("heading",name="Encomenda recebida")).to_be_visible()
        ref=guest.locator("small").inner_text();assert ref.startswith("ENC-")
        assert text(guest.locator("main strong"))=="2098,00MT"
        assert "841234567" not in guest.locator("main").inner_text()
        capture(guest,"D02-390")
        seller.goto(base+"/gestao/encomendas");seller.get_by_role("link",name=ref,exact=True).click()
        expect(seller.get_by_role("heading",name="Cliente P0 QA",exact=True)).to_be_visible()
        assert text(seller.locator("main section strong"))=="Total2098,00MT"
        capture(seller,"C04a-1440")
        seller.get_by_label("Estado",exact=True).select_option("Em processamento")
        seller.get_by_role("button",name="Guardar estado").click()
        expect(seller).to_have_url(base+"/gestao/encomendas")
        seller.get_by_role("link",name=ref,exact=True).click();seller.reload()
        expect(seller.get_by_label("Estado",exact=True)).to_have_value("Em processamento")
        guest.goto(seller.url);expect(guest.get_by_label("Palavra-passe")).to_be_visible()
        guest.close();seller.close();browser.close()
finally:
    if out: (out.parent/"commercial-browser-errors.json").write_text(json.dumps(errors,ensure_ascii=False,indent=2),encoding="utf-8")
assert not errors,errors
print("PASS: one product, two immutable links, preview without publication, 2098 MT purchase, same ref and persisted state")
