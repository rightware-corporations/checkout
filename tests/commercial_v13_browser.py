"""Production build, disposable localhost only. Set CHROMIUM to a Chromium executable."""
import os, secrets, tempfile, subprocess, re, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

origin="http://127.0.0.1:3467"
password=secrets.token_hex(20)
out=Path(os.getenv("ORDERX_OUTPUT","/tmp/ox13"))
out.mkdir(exist_ok=True)
errors=[]
viewport_errors=[]
def start():
    global proc
    proc=subprocess.Popen(["sh","deploy/commercial-start.sh"],env=env)
    for i in range(60):
        assert proc.poll() is None
        try:
            urllib.request.urlopen(origin+"/entrar",timeout=2).close()
            return
        except OSError:time.sleep(.2)
    raise RuntimeError("Server failed")
def quiesce():
    # Preserve cookies while stopping background browser requests before an intentional outage.
    for context in browser.contexts:
        for p in context.pages:
            p.goto("about:blank")
    assert not errors, errors
def stop():
    # Only the disposable localhost child is controlled here. Allow Next's
    # graceful shutdown to finish; on timeout explicitly exercise crash recovery.
    if proc.poll() is not None:
        return
    proc.terminate()
    try:
        proc.wait(timeout=35)
        print("STOP graceful",flush=True)
    except subprocess.TimeoutExpired:
        print("STOP forced after graceful timeout (disposable test server)",flush=True)
        proc.kill()
        proc.wait(timeout=10)
def page(w):
    ctx=browser.new_context(viewport={"width":w,"height":900},permissions=["clipboard-write","clipboard-read"])
    p=ctx.new_page()
    p.set_default_timeout(10000)
    p.on("pageerror",lambda e:errors.append(str(e)[:140]))
    p.on("console",lambda m:errors.append((m.text[:130], m.location.get("url","").split("?")[0])) if m.type=="error" else None)
    p.on("requestfailed",lambda req: print("REQUEST_FAILED",req.failure,req.url.split("?")[0],flush=True))
    return p
def goto(p,path):p.goto(origin+path)
def fill(p,**fields):
    for k,v in fields.items():
        el=p.locator('[name="'+k+'"]:visible')
        if el.evaluate('e=>e.tagName')=='SELECT':el.select_option(v)
        else:el.fill(v)
def click(p,label):p.get_by_role("button",name=label,exact=True).click()
def shot(p,name):
    p.evaluate('document.fonts.ready')
    p.screenshot(path=str(out/(name+'.png')),full_page=True)
    assert p.evaluate("document.documentElement.scrollWidth-innerWidth")<=1,name
    print("PASS",name,flush=True)
def responsive_views(p,profile,paths):
    original=p.viewport_size
    for width in (320,390,768,820,1024,1440):
        p.set_viewport_size({"width":width,"height":900})
        for label,path in paths:
            name=f"responsive-{profile}-{label}-{width}"
            try:
                response=p.goto(origin+path)
                assert response and response.ok, f"{name}: HTTP {response.status if response else 'unknown'}"
                shot(p,name)
            except Exception as e:
                viewport_errors.append(f"{name}: {str(e)[:250]}")
                print("FAIL",viewport_errors[-1],flush=True)
    p.set_viewport_size(original)
def login(p,email):
    goto(p,"/entrar")
    fill(p,email=email,password=password)
    click(p,"Entrar")
    p.wait_for_url(re.compile(".*/(admin|loja/.*)$"))
def code(p):
    return re.search('[a-f0-9]{48}',p.locator('main p').inner_text()).group()
def activate(p,email,c):
    goto(p,"/activar")
    fill(p,email=email,code=c,password=password)
    click(p,"Activar conta")
    p.wait_for_url('**/entrar?activada=1')
def enroll(p,label,plan,amount):
    email=label.lower()+"@example.test"
    goto(p,"/registo")
    fill(p,name=label,email=email,phone="840000000",plan=plan)
    click(p,"Pedir adesão")
    p.get_by_text('Pedido enviado').wait_for()
    goto(admin,'/admin')
    shop=admin.locator('article').filter(has_text=label)
    click(shop,"Aprovar")
    activate(p,email,code(admin))
    login(p,email)
    p.wait_for_url('**/loja/plano')
    goto(admin,'/admin')
    shop.locator('summary').first.click()
    fill(shop,reference='QA-'+label,amount=amount)
    shop.locator('input[type=checkbox]').check()
    click(shop,'Confirmar pagamento')
    admin.wait_for_url('**/admin')
    goto(p,'/loja/painel')
    p.get_by_role('heading',name='Painel').wait_for()
def product(p,name,price,extra=False):
    goto(p,'/loja/produtos')
    p.locator('summary').first.click()
    form=p.locator("details").first
    fill(form,name=name,price=price,stock="10",delivery="50")
    if name=="Kit":fill(form,priorPrice="700",stockMin="3")
    if extra:
        form.locator("select").select_option(index=1)
        import base64
        form.locator('input[type=file]').set_input_files({"name":"qa.png","mimeType":"image/png","buffer":base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAAJklEQVR4nGPUjZ3GQEvARFPTRy0YtWDUglELRi0YtWDUglELqAYAHFQBUA6DU5IAAAAASUVORK5CYII=")})
    click(form,"Publicar produto")
    card=p.locator('article').filter(has_text=name).first
    card.get_by_role('heading',name=name,exact=True).wait_for()
    click(card,'Copiar link')
    card.get_by_text("Copiado").wait_for()
    return p.evaluate('navigator.clipboard.readText()')
def exercise():
    global admin
    admin=page(1440)
    a,b,buyer=page(390),page(820),page(390)
    goto(buyer,"/")
    buyer.get_by_role("link",name="Planos",exact=True).click()
    prices=buyer.locator("#planos")
    assert "Order Bump" not in buyer.locator("body").inner_text()
    assert "10.000 pedidos" in prices.inner_text()
    for width in (320,390,768,820,1024,1440):
        buyer.set_viewport_size({"width":width,"height":900})
        assert buyer.evaluate("document.documentElement.scrollWidth-innerWidth")<=1
        prices.screenshot(path=str(out/("planos-"+str(width)+".png")))
    buyer.set_viewport_size({"width":390,"height":900})
    for key,name,price in [("basic","Básico","237"),("premium","Premium","697"),("scale","Escala","1.237")]:
        goto(buyer,"/#planos")
        card=prices.locator("article").filter(has_text=name)
        assert price+" MT" in card.inner_text()
        assert ("Oferta adicional" in card.inner_text())==(key!="basic")
        card.get_by_role("link",name="Escolher "+name).click()
        assert buyer.locator("select[name=plan]").input_value()==key
        if key=="premium":shot(buyer,"registo-premium")
    for arg in ["invalido","scale&plano=premium","__proto__"]:
        goto(buyer,"/registo?plano="+arg)
        assert buyer.locator("select[name=plan]").input_value()=="basic"
    print("PASS R18 public plans, registration and invalid selections",flush=True)
    responsive_views(buyer,"public",[("landing","/"),("login","/entrar"),("registo","/registo"),("activar","/activar"),("recuperar","/recuperar"),("confirmar","/recuperar/confirmar")])
    goto(buyer,"/recuperar")
    fill(buyer,email="unknown@example.test")
    click(buyer,"Pedir recuperação")
    buyer.get_by_text("Pedido recebido").wait_for()
    goto(a,'/entrar');shot(a,'entrada')
    login(admin,'admin@example.test')
    enroll(a,"Amora","premium","697")
    enroll(b,"Sol","basic","237")
    goto(admin,"/admin?v=definicoes")
    fill(admin,days="14",hours="Segunda a sexta, 8h–17h")
    click(admin,"Guardar preferências")
    admin.wait_for_load_state()
    goto(admin,"/admin")
    admin.get_by_role("link",name="A expirar em 14 dias").wait_for()
    goto(admin,"/admin?v=lojas&q=Amora")
    admin.locator("article h2 a").first.click()
    admin.get_by_text("Editar dados da loja").click()
    admin.locator("input[name=phone]").fill("840000099")
    click(admin,"Guardar alterações")
    admin.get_by_text("840000099",exact=False).first.wait_for()
    admin.get_by_text("Enviar aviso ao proprietário").click()
    admin.locator("textarea").fill("Renovação disponível")
    click(admin,"Enviar aviso")
    goto(a,"/loja/plano")
    a.get_by_text("Renovação disponível").wait_for()
    click(a,"Marcar como lido")
    a.get_by_text("Pedir ajuda",exact=True).click()
    fill(a,subject="Plano da loja",body="Quando posso renovar?")
    click(a,"Enviar pedido de apoio")
    a.get_by_text("Quando posso renovar?").wait_for()
    goto(b,"/loja/plano")
    assert "Renovação disponível" not in b.locator("main").inner_text()
    goto(admin,"/admin?v=suporte")
    fill(admin,body="Podes renovar no fim do mês.")
    click(admin,"Responder")
    admin.get_by_text("Marcar como resolvido").wait_for()
    shot(admin,"admin-resposta")
    click(admin,"Marcar como resolvido")
    admin.get_by_text("Resolvido",exact=False).first.wait_for()
    goto(a,"/loja/plano")
    a.get_by_text("Podes renovar no fim do mês.",exact=False).wait_for()
    shot(a,"loja-mensagens")
    click(a,"Marcar resposta como lida")
    goto(admin,"/admin?v=utilizadores&q=sol")
    for label in ("Bloquear conta","Desbloquear"):
        admin.locator("tr").filter(has_text="sol@example.test").locator("summary").click()
        admin.once("dialog",lambda d:d.accept())
        click(admin,label)
        admin.wait_for_url("**/admin?v=utilizadores")
        if label=="Bloquear conta":
            admin.get_by_text("Bloqueada",exact=True).wait_for()
            goto(b,"/loja/painel")
            b.wait_for_url("**/entrar")
    login(b,"sol@example.test")
    csv=origin+"/admin/exportar?dias=7"
    res=admin.request.get(csv)
    assert res.ok and "934,00" in res.text() and len(res.text().splitlines())==8
    assert admin.request.get(csv+"&dias=30").status==400
    assert a.request.get(csv).status==403 and buyer.request.get(csv).status==403
    print("PASS R17 shop, settings, cases, messages, access lock and CSV",flush=True)
    goto(a,"/loja/plano")
    a.get_by_text("Comunicar pagamento",exact=True).click()
    fill(a,reference="QA-RENOVAR")
    click(a,"Submeter referência")
    a.get_by_text("QA-RENOVAR",exact=False).wait_for()
    goto(admin,"/admin?v=pagamentos")
    admin.get_by_text("Conferir referência",exact=True).click()
    fill(admin,amount="697")
    admin.locator("input[type=checkbox]").check()
    shot(admin,"admin-renovacao")
    click(admin,"Validar renovação")
    admin.get_by_role("cell",name="QA-RENOVAR").wait_for()
    goto(a,"/loja/plano")
    a.get_by_text("Renovação #1 confirmada.").wait_for()
    print("PASS R17 renewal reviewed and posted",flush=True)
    responsive_views(admin,"r17",[(v,"/admin?v="+v) for v in ("seguranca","avisos","definicoes","suporte","relatorios")])
    goto(admin,"/admin")
    shot(admin,'admin')
    responsive_views(admin,"admin",[("dashboard","/admin"),("recuperacao","/admin/recuperacao")])
    for view,title in [("lojas","Lojas"),("adesoes","Adesões"),("utilizadores","Utilizadores"),("subscricoes","Subscrições"),("pagamentos","Pagamentos"),("planos","Planos"),("relatorios","Relatórios"),("auditoria","Auditoria"),("suporte","Suporte")]:
        goto(admin,"/admin?v="+view)
        admin.get_by_role("heading",name=title,exact=True).first.wait_for()
        shot(admin,"admin-r15-"+view)
    goto(admin,"/admin?v=lojas&q=Amora")
    assert admin.locator("article").count()==1
    admin.locator("article h2 a").first.click()
    admin.get_by_text("Ficha",exact=True).wait_for()
    shot(admin,"admin-ficha")
    admin.locator("main .oxad-links").get_by_text("Pagamentos").click()
    assert "QA-AMORA" in admin.locator("main").inner_text() and "QA-SOL" not in admin.locator("main").inner_text()
    goto(admin,"/admin?v=pagamentos")
    assert "QA-AMORA" in admin.locator("main").inner_text()
    goto(admin,"/admin?v=utilizadores")
    assert "amora@example.test" in admin.locator("main").inner_text()
    goto(a,"/admin?v=utilizadores")
    a.wait_for_url("**/entrar")
    responsive_views(admin,"admin-r15",[("lojas","/admin?v=lojas"),("pagamentos","/admin?v=pagamentos"),("utilizadores","/admin?v=utilizadores")])
    product(a,'Sérum','150')
    url=product(a,'Kit','500',True)
    shot(a,'catalogo')
    goto(a,"/loja/checkout")
    kit=a.locator("article").filter(has=a.get_by_role("heading",name="Kit",exact=True))
    fill(kit,headline="Kit especial",checkoutDescription="Oferta QA")
    click(kit,"Guardar checkout")
    a.get_by_role("heading",name="Meu Checkout").wait_for()
    responsive_views(a,"owner-r19",[("checkout","/loja/checkout"),("stock","/loja/historico"),("relatorios","/loja/relatorios")])
    basic_url=product(b,'Boné','50')
    # R19: use a disposable browser with all external requests intercepted.
    goto(a,"/loja/configuracoes")
    fill(a,pixel="123456789012345")
    a.locator('input[name=enabled]').check()
    click(a,"Guardar configuração")
    a.get_by_text("Configurado — validação externa pendente").wait_for()
    responsive_views(a,"owner-meta",[("configuracoes","/loja/configuracoes")])
    goto(b,"/loja/configuracoes")
    assert b.locator('input[name=pixel]').input_value()==""
    meta=page(390)
    requests=[]
    def intercept(route):
        u=route.request.url
        if u.startswith(origin+"/"):
            route.continue_()
        elif u=="https://connect.facebook.net/en_US/fbevents.js":
            requests.append(u)
            route.fulfill(status=200,content_type="application/javascript",body="try{parent.document.body;window.__isolated=false}catch(e){window.__isolated=true}")
        else:
            requests.append(u)
            route.abort()
    meta.context.route("**/*",intercept)
    meta.goto(basic_url)
    assert meta.get_by_role("region",name="Privacidade publicitária").count()==0
    meta.goto(url)
    assert meta.get_by_role("heading",name="Kit especial").count()==1
    assert meta.locator("del").count()==1
    assert meta.locator("iframe").count()==0 and not requests
    click(meta,"Autorizar medição publicitária")
    meta.wait_for_function("document.querySelector('iframe')!==null")
    frame=meta.locator("iframe").element_handle().content_frame()
    frame.wait_for_function("window.__isolated===true")
    assert not requests,requests
    assert frame.evaluate("fbq.queue.map(x=>Array.from(x))")==[
        ["set","autoConfig",False,"123456789012345"],
        ["init","123456789012345"],
        ["trackSingle","123456789012345","PageView"],
        ["trackSingle","123456789012345","ViewContent"]]
    meta.locator('input[name="name"]').focus()
    frame.wait_for_function("fbq.queue.some(x=>x[2]==='InitiateCheckout')")
    assert meta.locator('input[name="metaConsent"]').input_value()=="yes"
    click(meta,"Retirar autorização")
    assert meta.locator('input[name="metaConsent"]').input_value()=="no"
    assert meta.locator("iframe").count()==0
    goto(a,"/loja/produtos")
    kit=a.locator("article").filter(has=a.get_by_role("heading",name="Kit",exact=True))
    kit.get_by_text("Pixel deste produto",exact=True).click()
    fill(kit,mode="custom",pixel="222222222222222")
    click(kit,"Guardar Pixel do produto")
    meta.goto(url)
    click(meta,"Autorizar medição publicitária")
    frame=meta.locator("iframe").element_handle().content_frame()
    frame.wait_for_function("window.__isolated===true")
    assert frame.evaluate("fbq.queue.map(x=>Array.from(x))")[1]==["init","222222222222222"]
    assert not requests,requests
    meta.context.close()
    goto(a,"/loja/produtos")
    kit=a.locator("article").filter(has=a.get_by_role("heading",name="Kit",exact=True))
    kit.get_by_text("Pixel deste produto",exact=True).click()
    fill(kit,mode="inherit",pixel="")
    click(kit,"Guardar Pixel do produto")
    print("PASS R19 consent, tenant isolation, per-product override and isolated mock Pixel; no real Meta calls",flush=True)
    buyer.goto(basic_url)
    assert buyer.locator("input[name=extra]").count()==0
    assert "Sérum" not in b.locator("main").inner_text()
    responsive_views(buyer,"buyer",[("checkout",url.removeprefix(origin))])
    buyer.goto(url)
    buyer.locator('img[src^="/fotografia/"]').wait_for()
    assert not buyer.locator("input[name=extra]").is_checked()
    assert "Order Bump" not in buyer.locator("main").inner_text()
    shot(buyer,"oferta-opcional")
    photo_url=buyer.locator('img[src^="/fotografia/"]').get_attribute("src")
    response=buyer.request.get(origin+photo_url)
    assert response.ok and response.headers["content-type"]=="image/webp"
    fill(buyer,qty="2",name="Teste",phone="840000001",city="Matola",province="Maputo",street="Rua de teste")
    buyer.locator('input[type=checkbox]').check()
    shot(buyer,"checkout")
    click(buyer,"Confirmar pedido")
    buyer.get_by_text("Pedido recebido").wait_for()
    assert '1200' in re.sub(r'\s','',buyer.locator("main").inner_text())
    shot(buyer,'recibo')
    responsive_views(buyer,"buyer",[("recibo",buyer.url.removeprefix(origin))])
    goto(b,'/loja/pedidos')
    assert 'Teste' not in b.locator('main').inner_text()
    goto(a,'/loja/pedidos')
    click(a,'Confirmado')
    a.get_by_text('Confirmado',exact=False).last.wait_for(state='attached')
    shot(a,'pedidos')
    goto(a,'/loja/equipa')
    a.locator('summary').first.click()
    fill(a,email='runner@example.test',role='courier')
    click(a,'Gerar convite')
    courier=page(390)
    activate(courier,'runner@example.test',code(a))
    login(courier,'runner@example.test')
    assert 'Teste' not in courier.locator('main').inner_text()
    goto(a,'/loja/pedidos');click(a,'Atribuir entrega')
    goto(courier,'/loja/entregas')
    shot(courier,'estafeta')
    responsive_views(courier,"courier",[("entregas","/loja/entregas")])
    click(courier,'Entregue')
    assert 'Teste' not in courier.locator('main').inner_text()
    goto(a,'/loja/equipa');click(a,'Revogar acesso')
    goto(courier,'/loja/entregas');courier.wait_for_url('**/entrar')
    for role,view in [('finance','relatorios'),('support','pedidos'),('stock','produtos')]:
        goto(a,'/loja/equipa')
        a.locator('summary').first.click()
        email=role+'@example.test'
        fill(a,email=email,role=role)
        click(a,'Gerar convite')
        worker=page(390)
        activate(worker,email,code(a))
        login(worker,email)
        worker.wait_for_url('**/loja/'+view)
        if role=='finance':
            assert '840000001' not in worker.locator("main").inner_text()
        if role=="support":
            worker.get_by_text("Devolução",exact=True).click()
            click(worker,"Registar devolução")
            worker.get_by_text("Em análise",exact=False).wait_for()
        if role=='stock':
            assert '8 em stock' in worker.locator('main').inner_text()
            kit=worker.locator("article").filter(has_text="8 em stock")
            kit.get_by_text("Comunicar diferença").click()
            fill(kit,counted="7")
            click(kit,"Enviar contagem")
            worker.get_by_text("Contagem por validar",exact=False).wait_for()
        shot(worker,role)
        paths=[(view,"/loja/"+view)]
        if role=="stock": paths.append(("historico","/loja/historico"))
        responsive_views(worker,role,paths)
        goto(worker,'/admin')
        worker.wait_for_url('**/entrar')
        goto(worker,'/loja/equipa')
        worker.wait_for_url('**/loja/'+view)
        worker.context.close()
    goto(a,"/loja/painel")
    a.get_by_text("Devoluções em análise",exact=False).first.click()
    a.get_by_text("Confirmar recepção").wait_for()
    shot(a,"devolucao")
    click(a,"Confirmar recepção")
    a.get_by_text("Produto recebido",exact=False).wait_for()
    goto(a,"/loja/produtos")
    shot(a,"contagem")
    click(a,"Aprovar correcção")
    a.get_by_text("7 em stock",exact=False).first.wait_for()
    responsive_views(a,"owner",[(v,"/loja/"+v) for v in ("painel","produtos","pedidos","equipa","plano","operacoes")])
    backup=temp+'/copy.sqlite'
    restore=temp+'/restored.sqlite'
    subprocess.run(['node','scripts/commercial-db.mjs','backup',env['ORDERX_COMMERCIAL_DB'],backup],check=True)
    subprocess.run(['node','scripts/commercial-db.mjs','restore',backup,restore],check=True)
    quiesce();stop();start()
    goto(a,'/loja/pedidos')
    assert 'Entregue' in a.locator('article').inner_text()
    assert "Produto recebido" in a.locator("article").inner_text()
    goto(a,"/loja/produtos")
    assert "7 em stock" in a.locator("main").inner_text()
    goto(a,'/loja/painel');shot(a,'persistencia')
    goto(admin,'/admin')
    admin.once("dialog",lambda d:d.accept())
    click(admin.locator('article').filter(has_text="Amora"),"Suspender loja")
    goto(a,'/loja/painel');a.wait_for_url('**/entrar')
    goto(b,'/loja/pedidos')
    click(b,"Sair");goto(b,'/loja/pedidos');b.wait_for_url('**/entrar')
    quiesce();stop()
    env["ORDERX_COMMERCIAL_DB"]=restore
    start()
    goto(admin,"/admin")
    admin.wait_for_url("**/entrar")
    login(a,"amora@example.test")
    goto(a,"/loja/pedidos")
    assert "Entregue" in a.locator("article").inner_text()
    buyer.goto(url)
    assert buyer.request.get(origin+photo_url).ok
    shot(a,"restauro")
    assert not errors,errors
    print("PASS isolation, restart, suspension, logout, no console errors")
    assert not viewport_errors,viewport_errors
    print("PASS six-viewport matrix")
with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
    env={**os.environ,'PORT':'3467','ORDERX_VOLUME':temp,'HOST_BIND':'127.0.0.1','ORDERX_COMMERCIAL':'1','ORDERX_ORIGIN':origin,'ORDERX_COMMERCIAL_DB':temp+'/shops.db'}
    for k in ('ORDERX_DEMO','VERCEL','ORDERX_VERCEL_PREVIEW_ONLY','ORDERX_ADMIN_EMAIL','ORDERX_ADMIN_PASSWORD'):env.pop(k,None)
    # Only test recovery screens and the uniform public response. No issue/delivery call.
    env.update(ORDERX_META_PIXEL_LAB="mock",ORDERX_RECOVERY_ENABLED="1",ORDERX_RECOVERY_DELIVERY_URL="https://example.invalid/orderx-lab",ORDERX_RECOVERY_DELIVERY_SECRET=secrets.token_hex(24))
    subprocess.run(['node','scripts/commercial-admin.mjs'],check=True,env={**env,'ORDERX_ADMIN_EMAIL':'admin@example.test','ORDERX_ADMIN_PASSWORD':password})
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--disable-gpu'])
    start()
    try:exercise()
    finally:stop();browser.close()
