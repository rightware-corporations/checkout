# Install as /etc/nginx/orderx-proxy.inc (included by deploy/nginx-orderx.conf).
proxy_pass http://orderx_app;
proxy_http_version 1.1;
proxy_set_header Connection "";
proxy_set_header Host $host;
# Overwrite (never append) forwarding headers: the client cannot inject a chain.
proxy_set_header X-Forwarded-For $remote_addr;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header X-Real-IP $remote_addr;
proxy_read_timeout 30s;
proxy_send_timeout 30s;
proxy_hide_header X-Powered-By;
