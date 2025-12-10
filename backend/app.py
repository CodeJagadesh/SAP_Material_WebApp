from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import requests
from requests.auth import HTTPBasicAuth
import urllib3
from xml.etree import ElementTree as ET
import os

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

app = Flask(__name__, static_folder='../frontend', static_url_path='')
CORS(app)

# ⚠️ CHANGE THESE TO YOUR SAP ByD DETAILS
BYD_URL = "https://my440642.businessbydesign.cloud.sap/sap/bc/srt/scs/sap/managematerialin1"
USERNAME = "_RNZ1"
PASSWORD = "Welcome1"

# UOM Mapping
UOM_MAPPING = {
    'Percent': 'P1', 'Thousand': 'TH', 'Bag': 'BAG', 'Batch': 'BAT', 
    'Box': 'BX', 'Can, cylindrical': 'CAN', 'Metric carat': 'CT', 
    'Day(s)': 'DAY', 'Dozen': 'DZ', 'Each': 'EA', 'Foot': 'FT', 
    'Gallon (US)': 'GAL', 'Gram': 'GRM', 'Gross': 'GRO', 'Hectare': 'HAR', 
    'Hundred': 'HUR', 'Inch': 'IN', 'Kilogram': 'KG', 'Kilometer': 'KM', 
    'Liter': 'L', 'Meter': 'M', 'Microgram': 'MCG', 'Milligram': 'MG', 
    'Milliliter': 'ML', 'Millimeter': 'MM', 'Minute': 'MIN', 'Month': 'MON', 
    'Ounce': 'OZ', 'Pair': 'PR', 'Pint': 'PT', 'Pound': 'LB', 'Reel': 'REL', 
    'Roll': 'ROL', 'Second': 'SEC', 'Sheet': 'SHT', 'Square centimeter': 'CM2', 
    'Square foot': 'FT2', 'Square inch': 'IN2', 'Square kilometer': 'KM2', 
    'Square meter': 'M2', 'Square millimeter': 'MM2', 'Strip': 'STR', 
    'Ton': 'TON', 'Yard': 'YD', 'Year': 'ANN'
}

def parse_soap_response(xml_response_text):
    """Parse SOAP response for errors."""
    try:
        root = ET.fromstring(xml_response_text)
        namespaces = {
            'soap-env': 'http://schemas.xmlsoap.org/soap/envelope/',
            'n0': 'http://sap.com/xi/SAPGlobal20/Global',
        }
        
        log_items = root.findall('.//n0:Log/n0:Item', namespaces)
        if log_items:
            errors = []
            for item in log_items:
                note = item.findtext('n0:Note', namespaces=namespaces)
                severity = item.findtext('n0:SeverityCode', namespaces=namespaces)
                if note and severity == '3':
                    errors.append(note.strip())
            if errors:
                return "SAP Error: " + " | ".join(errors)
        
        faultstring_element = root.find('.//soap-env:Fault/faultstring', namespaces)
        if faultstring_element is not None:
            return f"SOAP Fault: {faultstring_element.text}"
        
        return None
    except Exception as e:
        return f"Parse error: {str(e)}"

def create_material_service(material_id, description, uom, category):
    """Create material in SAP ByD."""
    
    soap_xml = f"""<?xml version="1.0" encoding="utf-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"
                  xmlns:glob="http://sap.com/xi/SAPGlobal20/Global">
    <soapenv:Header/>
    <soapenv:Body>
        <glob:MaterialBundleMaintainRequest_sync_V1>
            <Material actionCode="01">
                <InternalID>{material_id}</InternalID>
                <ProductCategoryID>{category}</ProductCategoryID>
                <BaseMeasureUnitCode>{uom}</BaseMeasureUnitCode>
                <Description actionCode="01">
                    <Description languageCode="EN">{description}</Description>
                </Description>
            </Material>
        </glob:MaterialBundleMaintainRequest_sync_V1>
    </soapenv:Body>
</soapenv:Envelope>"""
    
    headers = {
        "Content-Type": "text/xml; charset=utf-8",
        "SOAPAction": "",
        "Accept": "text/xml"
    }

    try:
        print(f"\n{'='*70}")
        print(f"Creating: {material_id} - {description}")
        
        response = requests.post(
            BYD_URL,
            data=soap_xml.encode("utf-8"),
            headers=headers,
            auth=HTTPBasicAuth(USERNAME, PASSWORD),
            verify=False,
            timeout=30
        )

        result = {
            "material_id": material_id,
            "description": description,
            "uom": uom,
            "category": category,
            "success": False,
            "internal_id": None,
            "uuid": None,
            "error_detail": None
        }

        if response.status_code == 200:
            error_message = parse_soap_response(response.text)
            
            if error_message:
                result["error_detail"] = error_message
                print(f"❌ Error: {error_message}")
                return result
                
            try:
                root = ET.fromstring(response.text)
                namespaces = {'n0': 'http://sap.com/xi/SAPGlobal20/Global'}
                material_node = root.find('.//n0:Material', namespaces)
                
                if material_node is not None:
                    internal_id = material_node.findtext('InternalID')
                    uuid = material_node.findtext('UUID')
                    
                    if internal_id:
                        result["internal_id"] = internal_id.strip()
                        result["uuid"] = uuid.strip() if uuid else "N/A"
                        result["success"] = True
                        result["id_changed"] = (internal_id.strip() != material_id)
                        
                        if result["id_changed"]:
                            print(f"⚠️  Created with SAP ID: {internal_id.strip()}")
                        else:
                            print(f"✅ Success: {internal_id.strip()}")
                        
                        return result
                        
            except Exception as e:
                result["error_detail"] = f"Parse error: {str(e)}"
                print(f"❌ Parse error: {str(e)}")
        else:
            result["error_detail"] = f"HTTP {response.status_code}"
            print(f"❌ HTTP {response.status_code}")

        return result

    except Exception as e:
        print(f"❌ Network error: {str(e)}")
        return {
            "material_id": material_id,
            "success": False,
            "error_detail": f"Network error: {str(e)}"
        }

# Serve the main HTML page
@app.route('/')
def index():
    return send_from_directory('../frontend', 'index.html')

@app.route('/api/create-material-excel', methods=['POST'])
def create_material_excel():
    """Excel VBA endpoint - No login required, uses API key instead."""
    try:
        # Check API key for security
        api_key = request.headers.get('X-API-Key')
        if api_key != "YOUR-SECRET-KEY-123":  # Change this!
            return jsonify({"success": False, "error": "Invalid API key"}), 401
        
        data = request.json
        material_id = data.get('material_id', '').strip()
        description = data.get('description', '').strip()
        uom_display = data.get('uom', 'Each')
        category = data.get('category', 'FG_1')
        
        if not material_id or not description:
            return jsonify({
                "success": False, 
                "error": "Material ID and Description are required"
            }), 400
        
        uom = UOM_MAPPING.get(uom_display, uom_display)
        result = create_material_service(material_id, description, uom, category)
        return jsonify(result), 200
        
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500

@app.route('/api/create-batch', methods=['POST'])
def create_batch():
    """Batch material creation endpoint."""
    try:
        data = request.json
        materials = data.get('materials', [])
        
        if not materials:
            return jsonify({
                "success": False,
                "error": "No materials provided"
            }), 400
        
        results = []
        success_count = 0
        failed_count = 0
        
        print(f"\n{'='*70}")
        print(f"BATCH CREATION: Processing {len(materials)} materials")
        print(f"{'='*70}")
        
        for idx, mat in enumerate(materials, 1):
            material_id = mat.get('material_id', '').strip()
            description = mat.get('description', '').strip()
            uom_display = mat.get('uom', 'Each')
            category = mat.get('category', 'FG_1')
            
            print(f"\n[{idx}/{len(materials)}] Processing: {material_id}")
            
            if not material_id or not description:
                print(f"  ❌ Skipped: Missing required fields")
                results.append({
                    "material_id": material_id,
                    "success": False,
                    "error": "Missing required fields"
                })
                failed_count += 1
                continue
            
            uom = UOM_MAPPING.get(uom_display, uom_display)
            
            if idx > 1:
                import time
                time.sleep(0.5)
            
            result = create_material_service(material_id, description, uom, category)
            results.append(result)
            
            if result.get('success'):
                success_count += 1
            else:
                failed_count += 1
        
        print(f"\n{'='*70}")
        print(f"BATCH COMPLETE: {success_count} successful, {failed_count} failed")
        print(f"{'='*70}\n")
        
        return jsonify({
            "success": True,
            "total": len(materials),
            "successful": success_count,
            "failed": failed_count,
            "results": results
        }), 200
        
    except Exception as e:
        print(f"❌ Batch Error: {str(e)}")
        return jsonify({"success": False, "error": str(e)}), 500

if __name__ == '__main__':
    print("\n" + "="*70)
    print("SAP ByD Material Creator - Web Application")
    print("="*70)
    print(f"SAP URL: {BYD_URL}")
    print("\n🌐 Open in browser: http://localhost:5000")
    print("📱 Share with team: http://YOUR_IP_ADDRESS:5000")
    print("\nPress Ctrl+C to stop\n")
if __name__ == '__main__':
    import os
    port = int(os.environ.get('PORT', 5000))
    app.run(debug=False, host='0.0.0.0', port=port)
