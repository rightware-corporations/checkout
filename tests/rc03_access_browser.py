"""RC03 end-to-end acceptance. Fresh, disposable loopback lab only; never production."""
import os
import re
import secrets
import sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect


def run():
    base = os.environ.get('CHECKOUT_TEST_URL', 'http://127.0.0.1:3140').rstrip('/')
    origin = urlsplit(base)
    if (os.environ.get('ORDERX_RC03_DISPOSABLE') != '1' or
            origin.scheme not in ('http', 'https') or
            origin.hostname not in ('127.0.0.1', 'localhost', '::1') or
            origin.username or origin.password or origin.path or origin.query or origin.fragment):
        raise RuntimeError('Disposable loopback lab and explicit opt-in required')
    admin_user = os.environ['ORDERX_ADMIN_USERNAME']
    admin_password = os.environ['ORDERX_ADMIN_PASSWORD']
    suffix = secrets.token_hex(5)
    merchant = 'qa.merchant.' + suffix
    merchant_password = secrets.token_urlsafe(32)
    shop = 'Loja QA ' + suffix
    product = 'Produto QA ' + suffix
    errors = []

    def ok(label):
        print('PASS ' + label, flush=True)

    def open_page(context, width=1440):
        page = context.new_page()
        page.set_viewport_size({'width': width, 'height': 900})
        page.on('pageerror', lambda _: errors.append('pageerror'))
        return page

    def go(page, path):
        page.goto(base + path, wait_until='domcontentloaded')
        assert urlsplit(page.url).netloc == origin.netloc

    def login(page, path, user, password):
        go(page, path)
        page.locator('input[name="username"]').fill(user)
        page.locator('input[name="password"]').fill(password)
        page.get_by_role('button', name='Entrar', exact=True).click()

    def registration(page, user, name):
        go(page, '/registo')
        for key, value in {'shopName': name, 'contactName': 'Responsável QA',
                           'phone': '849990000', 'email': user + '@example.invalid',
                           'username': user}.items():
            page.locator('input[name="' + key + '"]').fill(value)
        page.get_by_role('button', name='Enviar pedido').click()
        expect(page).to_have_url(re.compile(r'/registo\?estado=recebido$'))

    def activation(page, code):
        go(page, '/activar')
        for key, value in {'username': merchant, 'code': code, 'password': merchant_password,
                           'passwordConfirm': merchant_password}.items():
            page.locator('input[name="' + key + '"]').fill(value)
        page.get_by_role('button', name='Activar e continuar').click()

    def no_overflow(page):
        for width in (390, 820, 1440):
            page.set_viewport_size({'width': width, 'height': 900})
            page.evaluate('document.fonts.ready')
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), args=['--no-sandbox'])
        try:
            ac = browser.new_context()
            mc = browser.new_context()
            bc = browser.new_context()
            admin, seller, guest = open_page(ac), open_page(mc), open_page(bc, 390)
            go(guest, '/admin')
            expect(guest).to_have_url(re.compile(r'/admin/login$'))
            login(admin, '/admin/login', admin_user, admin_password)
            expect(admin.get_by_role('heading', name='Adesão de comerciantes')).to_be_visible()
            # Refuse all mutation if the lab is not empty.
            expect(admin.get_by_text('Conta do comerciante por activar', exact=True)).to_be_visible()
            expect(admin.get_by_role('heading', name='Sem pedidos registados')).to_be_visible()
            no_overflow(admin)
            go(admin, '/gestao/encomendas')
            expect(admin.get_by_role('heading', name='Entrar na loja')).to_be_visible()
            ok('admin login, fresh lab guard, guest/admin isolation')

            registration(seller, merchant, shop)
            registration(seller, merchant, shop)
            rejected_user = 'qa.reject.' + suffix
            rejected_shop = 'Rejeição QA ' + suffix
            registration(guest, rejected_user, rejected_shop)
            go(admin, '/admin')
            rejected_card = admin.locator('article').filter(has=admin.get_by_role('heading', name=rejected_shop, exact=True))
            rejected_card.get_by_role('button', name='Rejeitar', exact=True).click()
            expect(rejected_card.locator('.ox-admin-status')).to_have_text('Rejeitado')
            card = admin.locator('article').filter(has=admin.get_by_role('heading', name=shop, exact=True))
            expect(card).to_have_count(1)
            expect(card.locator('.ox-admin-status')).to_have_text('Pendente')
            no_overflow(admin)
            ok('registration, duplicate suppression and rejection')

            activation(seller, '0' * 64)
            expect(seller).to_have_url(re.compile(r'/activar\?erro=acesso$'))
            card.get_by_role('button', name='Aprovar adesão').click()
            code_field = card.get_by_label('Código de activação', exact=True)
            expect(code_field).to_be_visible()
            code = code_field.input_value()
            assert re.fullmatch(r'[0-9a-f]{64}', code)
            assert code not in admin.url
            admin.reload()
            expect(admin.get_by_label('Código de activação', exact=True)).to_have_count(0)
            expect(card.locator('.ox-admin-status')).to_have_text('Aprovado')
            ok('approval, valid code shown once, invalid activation denied')

            activation(seller, code)
            expect(seller).to_have_url(re.compile(r'/gestao\?estado=activado$'))
            assert code not in seller.url and merchant_password not in seller.url
            activation(guest, code)
            expect(guest).to_have_url(re.compile(r'/activar\?erro=acesso$'))
            code = None
            login(seller, '/gestao', merchant, merchant_password)
            expect(seller.get_by_role('heading', name='Visão geral de vendas')).to_be_visible()
            go(seller, '/admin')
            expect(seller).to_have_url(re.compile(r'/admin/login$'))
            go(admin, '/admin')
            expect(card.locator('.ox-admin-status')).to_have_text('Activado')
            expect(admin.get_by_text('Conta do comerciante configurada', exact=True)).to_be_visible()
            expect(admin.get_by_role('button', name='Aprovar adesão')).to_have_count(0)
            ok('activation, replay denied, merchant login and admin isolation')

            go(seller, '/gestao/produtos/novo')
            seller.get_by_label('Nome do produto').fill(product)
            seller.get_by_label('Preço base (MT)').fill('999')
            seller.get_by_role('button', name='Guardar produto').click()
            expect(seller.get_by_role('heading', name=product, exact=True)).to_be_visible()
            seller.get_by_role('link', name='Criar checkout', exact=True).click()
            seller.get_by_label('Entrega fixa (MT)').fill('100')
            seller.get_by_role('button', name='Publicar link', exact=True).click()
            expect(seller).to_have_url(re.compile(r'/gestao/checkouts\?publicado=[0-9a-f]{18}$'))
            slug = urlsplit(seller.url).query.split('=')[1]
            go(guest, '/c/' + slug)
            expect(guest.get_by_role('heading', name=product, exact=True)).to_be_visible()
            guest.get_by_label('Quantidade').select_option('2')
            for key, value in {'name': 'Comprador QA', 'phone': '849990001', 'province': 'Maputo',
                               'city': 'Matola', 'address': 'Rua fictícia QA'}.items():
                guest.locator('[name="' + key + '"]').fill(value)
            guest.get_by_role('button', name='Encomendar agora').click()
            expect(guest.get_by_role('heading', name='Encomenda recebida')).to_be_visible()
            ref = guest.locator('small').inner_text()
            assert ref.startswith('ENC-')
            go(seller, '/gestao/encomendas')
            seller.get_by_role('link', name=ref, exact=True).click()
            expect(seller.get_by_role('heading', name='Comprador QA', exact=True)).to_be_visible()
            seller.reload()
            expect(seller.get_by_role('heading', name='Comprador QA', exact=True)).to_be_visible()
            ok('commercial path and persisted order after reload')

            # Preserve an earlier cookie snapshot to check revocation, not merely UI hiding.
            old_merchant = mc.storage_state()
            login(seller, '/admin/login', admin_user, admin_password)
            expect(seller.get_by_role('heading', name='Adesão de comerciantes')).to_be_visible()
            old_context = browser.new_context(storage_state=old_merchant)
            try:
                old_page = open_page(old_context)
                go(old_page, '/gestao/encomendas')
                expect(old_page.get_by_role('heading', name='Entrar na loja')).to_be_visible()
            finally:
                old_context.close()
            seller.get_by_role('button', name='Sair', exact=True).click()
            expect(seller).to_have_url(re.compile(r'/admin/login$'))
            go(seller, '/admin')
            expect(seller).to_have_url(re.compile(r'/admin/login$'))
            assert not errors
            ok('identity switch revocation, admin logout and no page errors')
        finally:
            browser.close()
    print('PASS RC03 access browser gate; restart persistence tested separately', flush=True)


if __name__ == '__main__':
    try:
        run()
    except Exception as error:
        # Do not print Playwright call logs, input values, activation codes or cookies.
        print('FAIL RC03 access browser gate: ' + type(error).__name__, file=sys.stderr)
        sys.exit(1)
