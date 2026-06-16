import os
import xml.etree.ElementTree as ET
import requests
from bs4 import BeautifulSoup
import re
import datetime
from flask import Flask, render_template, jsonify, request

app = Flask(__name__)

# In-memory cache to save bandwidth and load faster
_cache = {
    'data': None,
    'last_updated': None
}

def fetch_and_parse_release_notes():
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36'
    }
    response = requests.get(url, headers=headers, timeout=15)
    response.raise_for_status()
    
    namespaces = {'atom': 'http://www.w3.org/2005/Atom'}
    root = ET.fromstring(response.content)
    
    release_notes = []
    
    for entry in root.findall('atom:entry', namespaces):
        title_elem = entry.find('atom:title', namespaces)
        updated_elem = entry.find('atom:updated', namespaces)
        link_elem = entry.find('atom:link[@rel="alternate"]', namespaces)
        if link_elem is None:
            link_elem = entry.find('atom:link', namespaces)
            
        content_elem = entry.find('atom:content', namespaces)
        
        date_str = title_elem.text if title_elem is not None else ""
        updated_str = updated_elem.text if updated_elem is not None else ""
        link_url = link_elem.attrib.get('href') if link_elem is not None else ""
        html_content = content_elem.text if content_elem is not None else ""
        
        # Parse the HTML content to extract individual updates split by <h3> headings
        soup = BeautifulSoup(html_content, 'html.parser')
        
        current_update_type = "Update"
        current_update_elements = []
        
        children = list(soup.contents)
        updates_in_entry = []
        
        for child in children:
            if child.name == 'h3':
                if current_update_elements:
                    updates_in_entry.append({
                        'type': current_update_type,
                        'content_html': ''.join(str(e) for e in current_update_elements),
                        'content_text': ''.join(e.get_text() if hasattr(e, 'get_text') else str(e) for e in current_update_elements).strip()
                    })
                    current_update_elements = []
                current_update_type = child.get_text().strip()
            else:
                if str(child).strip():
                    current_update_elements.append(child)
                    
        # Add the trailing update
        if current_update_elements or current_update_type != "Update":
            updates_in_entry.append({
                'type': current_update_type,
                'content_html': ''.join(str(e) for e in current_update_elements),
                'content_text': ''.join(e.get_text() if hasattr(e, 'get_text') else str(e) for e in current_update_elements).strip()
            })
            
        # Fallback if no specific <h3> headers were found
        if not updates_in_entry and html_content.strip():
            updates_in_entry.append({
                'type': 'Update',
                'content_html': html_content,
                'content_text': soup.get_text().strip()
            })
            
        for idx, update in enumerate(updates_in_entry):
            clean_text = re.sub(r'\s+', ' ', update['content_text']).strip()
            update_id = f"{updated_str}_{idx}"
            
            release_notes.append({
                'id': update_id,
                'date': date_str,
                'updated': updated_str,
                'link': link_url,
                'type': update['type'],
                'content_html': update['content_html'].strip(),
                'content_text': clean_text
            })
            
    return release_notes

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    
    if force_refresh or _cache['data'] is None:
        try:
            notes = fetch_and_parse_release_notes()
            _cache['data'] = notes
            _cache['last_updated'] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        except Exception as e:
            if _cache['data'] is not None:
                return jsonify({
                    'status': 'warning',
                    'error': str(e),
                    'last_updated': _cache['last_updated'],
                    'notes': _cache['data']
                })
            else:
                return jsonify({'status': 'error', 'error': str(e)}), 500
                
    return jsonify({
        'status': 'success',
        'last_updated': _cache['last_updated'],
        'notes': _cache['data']
    })

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=True)
