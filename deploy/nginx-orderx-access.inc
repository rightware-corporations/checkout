# Install as /etc/nginx/orderx-access.inc. Controlled access until go-live is authorised:
# only the listed operator/client addresses reach the application (others get 403).
# Replace with the real operator IPs; at go-live replace the whole content with "allow all;".
# Keys on the real client address: set_real_ip_from must be configured if a proxy is in front.
allow 127.0.0.1;
allow ::1;
# allow 198.51.100.10;   # operator
deny all;
