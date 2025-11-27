import re
import requests

headers = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"}

link_base = "https://commons.wikimedia.org/wiki/File:"
image_name = "Nottingham_Castle_-_geograph.org.uk_-_1670859.jpg"

full_link = link_base + image_name
response = requests.get(full_link, headers=headers)
site_data = response.text

response = requests.get(full_link, headers=headers)
site_data = response.text

pattern = r'<meta property="og:image" content="([^"]+)"'
match = re.search(pattern, site_data)
if match:
	image_url = match.group(1)
	print(image_url)