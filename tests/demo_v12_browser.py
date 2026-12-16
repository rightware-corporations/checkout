"""Local demo only. Start Next on port 3388 with the three demo flags."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

out=Path(os.getenv("ORDERX_OUTPUT","/tmp/ox12"))
out.mkdir(exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM","/tmp/chromium"),args=["--no-sandbox","--disable-gpu"])
    for width in (390,1440,820):
        ctx=browser.new_context(viewport={"width":width,"height":900},permissions=["clipboard-read","clipboard-write"])
        p=ctx.new_page()
        p.set_default_timeout(4500)
        errors=[]
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.on("console",lambda m:errors.append(m.text[:130]) if m.type=="error" else None)
        def hit(name):
            p.get_by_text(name,exact=True).first.click()
        def shot(name):
            p.evaluate("document.fonts.ready")
            overflow=p.evaluate("document.documentElement.scrollWidth-innerWidth")
            print(width,name,overflow,errors,flush=True)
            p.screenshot(path=str(out/f"{width}-{name}.png"),full_page=True)
            assert overflow<=1
        p.goto("http://127.0.0.1:3388/entrar")
        assert not p.locator("input").count()
        shot("login")
        hit("Entrar")
        p.get_by_text("A tua loja",exact=True).wait_for()
        shot("painel")
        hit("Planos")
        hit("Escolher Premium")
        p.get_by_text("Plano actual",exact=True).wait_for()
        shot("planos")
        hit("Produtos")
        hit("Novo produto")
        p.get_by_label("Nome do produto").fill("Kit Amora")
        p.get_by_label("Preço em MT").fill("500")
        p.get_by_label("Order Bump").select_option("serum")
        shot("novo")
        hit("Publicar produto")
        hit("Copiar link")
        p.get_by_text("Copiado",exact=True).wait_for()
        url=p.evaluate("navigator.clipboard.readText()")
        assert url.startswith("http://127.0.0.1:3388/demo/compra/")
        hit("Voltar aos produtos")
        p.get_by_text("Kit Amora",exact=True).wait_for()
        shot("produtos")
        for extra in (False,True):
            p.goto(url)
            p.get_by_label("Quantidade").select_option("2")
            if extra:p.locator(".ox-bump input").check()
            shot("checkout"+str(int(extra)))
            p.get_by_role("button",name="Confirmar pedido").click()
            p.get_by_text("Pedido recebido",exact=True).wait_for()
            shot("recibo")
            hit("Ver no painel da loja")
            p.locator(".sale").first.wait_for()
            assert p.evaluate('JSON.parse(localStorage.getItem("orderx-showcase-v2:orders"))[0].total')==(199500 if extra else 110000)
        p.locator(".sale select").first.select_option("Confirmado")
        p.reload()
        p.get_by_label("Filtrar por estado").select_option("Confirmado")
        assert p.locator(".sale").count()==1
        shot("pedidos")
        assert not errors,errors
        ctx.close()
