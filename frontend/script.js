// Global variables
let createdMaterials = [];

// Tab switching
function openTab(tabName) {
    const tabs = document.querySelectorAll('.tab-content');
    const buttons = document.querySelectorAll('.tab-button');
    
    tabs.forEach(tab => tab.classList.remove('active'));
    buttons.forEach(btn => btn.classList.remove('active'));
    
    document.getElementById(tabName).classList.add('active');
    event.target.classList.add('active');
}

// Add to console
function addToConsole(message, type = 'normal') {
    const output = document.getElementById('output');
    const line = document.createElement('div');
    line.className = `console-line console-${type}`;
    line.textContent = message;
    output.appendChild(line);
    output.scrollTop = output.scrollHeight;
}

// Validate Material ID
function validateMaterialId(matId) {
    if (!matId) {
        return { valid: false, message: "Material ID cannot be empty" };
    }
    
    if (/^\d+$/.test(matId)) {
        if (matId.length < 6 || matId.length > 7) {
            return { valid: false, message: `Numeric ID must be 6-7 digits. Your ID has ${matId.length} digits.` };
        }
        const num = parseInt(matId);
        if (num < 100000 || num > 9999999) {
            return { valid: false, message: "Numeric ID must be 100000-9999999" };
        }
    } else {
        if (matId.length > 20) {
            return { valid: false, message: "ID too long. Max 20 characters." };
        }
        if (!/^[A-Za-z]/.test(matId)) {
            return { valid: false, message: "Alphanumeric ID must start with a letter" };
        }
    }
    
    return { valid: true };
}

// Single Material Form Submit
document.getElementById('singleForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const materialId = document.getElementById('materialId').value.trim();
    const description = document.getElementById('description').value.trim();
    const uom = document.getElementById('uom').value;
    const category = document.getElementById('category').value;
    
    // Validate
    const validation = validateMaterialId(materialId);
    if (!validation.valid) {
        alert(`Invalid Material ID!\n\n${validation.message}`);
        return;
    }
    
    if (!description) {
        alert('Description is required!');
        return;
    }
    
    addToConsole('='.repeat(70));
    addToConsole(`Creating material: ${materialId}`);
    
    try {
        const response = await fetch('/api/create-material', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                material_id: materialId,
                description: description,
                uom: uom,
                category: category
            })
        });
        
        const result = await response.json();
        
        if (result.success) {
            const sapId = result.internal_id || 'N/A';
            const idChanged = result.id_changed;
            
            if (idChanged) {
                addToConsole(`⚠️  Material created but SAP changed ID to: ${sapId}`, 'warning');
                addToConsole(`  (SAP is using AUTO-NUMBERING)`, 'warning');
            } else {
                addToConsole(`✅ SUCCESS! Material: ${materialId}`, 'success');
            }
            
            addToConsole(`  Description: ${description}`);
            addToConsole(`  UoM: ${uom}`);
            addToConsole(`  Category: ${category}`);
            addToConsole('='.repeat(70));
            
            createdMaterials.push({
                your_id: materialId,
                sap_id: sapId,
                description: description,
                uom: uom,
                category: category,
                status: 'SUCCESS',
                timestamp: new Date().toLocaleString()
            });
            
            // Clear form
            document.getElementById('materialId').value = '';
            document.getElementById('description').value = '';
            
            alert('Material created successfully!');
        } else {
            const error = result.error_detail || result.error || 'Unknown error';
            addToConsole(`❌ ERROR: ${error}`, 'error');
            addToConsole('='.repeat(70));
            alert(`Error!\n\n${error}`);
        }
    } catch (error) {
        addToConsole(`❌ Connection Error: ${error.message}`, 'error');
        addToConsole('Make sure backend is running!', 'error');
        addToConsole('='.repeat(70));
        alert(`Connection Error!\n\n${error.message}`);
    }
});

// CSV Preview
function previewCSV() {
    const fileInput = document.getElementById('csvFile');
    const preview = document.getElementById('csvPreview');
    const file = fileInput.files[0];
    
    if (!file) {
        preview.textContent = 'No file selected';
        return;
    }
    
    const reader = new FileReader();
    reader.onload = function(e) {
        const text = e.target.result;
        const lines = text.split('\n').filter(line => line.trim());
        
        let previewText = 'Material ID | Description | UoM | Category\n';
        previewText += '-'.repeat(60) + '\n';
        
        // Skip header, show first 10 rows
        for (let i = 1; i < Math.min(11, lines.length); i++) {
            const cols = lines[i].split(',');
            if (cols.length >= 4) {
                const matId = cols[0].trim();
                const desc = cols[1].trim().substring(0, 20);
                const uom = cols[2].trim();
                const cat = cols[3].trim();
                previewText += `${matId} | ${desc} | ${uom} | ${cat}\n`;
            }
        }
        
        if (lines.length > 11) {
            previewText += `\n... and ${lines.length - 11} more rows`;
        }
        
        preview.textContent = previewText;
        addToConsole(`📋 CSV Preview loaded: ${lines.length - 1} materials`);
    };
    
    reader.readAsText(file);
}

// Create Batch from CSV
async function createBatch() {
    const fileInput = document.getElementById('csvFile');
    const file = fileInput.files[0];
    
    if (!file) {
        alert('Please select a CSV file first!');
        return;
    }
    
    const reader = new FileReader();
    reader.onload = async function(e) {
        const text = e.target.result;
        const lines = text.split('\n').filter(line => line.trim());
        
        if (lines.length < 2) {
            alert('CSV file is empty or invalid!');
            return;
        }
        
        const materials = [];
        for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',');
            if (cols.length >= 4) {
                materials.push({
                    material_id: cols[0].trim(),
                    description: cols[1].trim(),
                    uom: cols[2].trim(),
                    category: cols[3].trim()
                });
            }
        }
        
        if (materials.length === 0) {
            alert('No valid materials found in CSV!');
            return;
        }
        
        if (!confirm(`Create ${materials.length} materials from CSV?`)) {
            return;
        }
        
        addToConsole('='.repeat(70));
        addToConsole(`BATCH CREATION: Processing ${materials.length} materials...`);
        addToConsole('='.repeat(70));
        
        try {
            const response = await fetch('/api/create-batch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ materials: materials })
            });
            
            const result = await response.json();
            
            if (result.success) {
                addToConsole('');
                addToConsole('✅ BATCH COMPLETE!', 'success');
                addToConsole(`  Total: ${result.total}`);
                addToConsole(`  Successful: ${result.successful}`, 'success');
                addToConsole(`  Failed: ${result.failed}`, result.failed > 0 ? 'error' : 'normal');
                addToConsole('='.repeat(70));
                
                // Add to created materials
                result.results.forEach(res => {
                    if (res.success) {
                        createdMaterials.push({
                            your_id: res.material_id,
                            sap_id: res.internal_id || 'N/A',
                            description: res.description,
                            uom: res.uom,
                            category: res.category,
                            status: 'SUCCESS',
                            timestamp: new Date().toLocaleString()
                        });
                    }
                });
                
                alert(`Batch Complete!\n\nSuccessful: ${result.successful}\nFailed: ${result.failed}`);
            } else {
                addToConsole(`❌ Batch Error: ${result.error}`, 'error');
                addToConsole('='.repeat(70));
            }
        } catch (error) {
            addToConsole(`❌ Error: ${error.message}`, 'error');
            addToConsole('='.repeat(70));
            alert(`Error!\n\n${error.message}`);
        }
    };
    
    reader.readAsText(file);
}

// Download CSV Template
function downloadTemplate() {
    const csv = 'material_id,description,uom,category\n' +
                '100001,Sample Material 1,Each,FG_1\n' +
                '100002,Sample Material 2,Kilogram,RM_1\n' +
                'MAT001,Sample Material 3,Box,FG_1\n';
    
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'material_template.csv';
    a.click();
    window.URL.revokeObjectURL(url);
    
    addToConsole('✅ Template downloaded: material_template.csv');
    alert('Template downloaded successfully!');
}

// Download Results
function downloadResults() {
    if (createdMaterials.length === 0) {
        alert('No materials created yet!');
        return;
    }
    
    let csv = 'Your ID,SAP ID,Description,UoM,Category,Status,Timestamp\n';
    createdMaterials.forEach(mat => {
        csv += `${mat.your_id},${mat.sap_id},${mat.description},${mat.uom},${mat.category},${mat.status},${mat.timestamp}\n`;
    });
    
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `created_materials_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
    
    addToConsole('✅ Results downloaded successfully');
    alert('Results saved successfully!');
}

// Clear Form
function clearForm() {
    document.getElementById('materialId').value = '';
    document.getElementById('description').value = '';
    document.getElementById('uom').value = 'Each';
    document.getElementById('category').value = 'FG_1';
}

// Fill Sample Data
function fillSample() {
    document.getElementById('materialId').value = 'MAT001';
    document.getElementById('description').value = 'Sample Test Material';
    document.getElementById('uom').value = 'Each';
    document.getElementById('category').value = 'FG_1';
    
    addToConsole('='.repeat(70));
    addToConsole('📝 SAMPLE VALID MATERIAL IDs:');
    addToConsole('  Numeric: 100001, 234567, 999999');
    addToConsole('  Alphanumeric: MAT001, PROD123, A12345');
    addToConsole('='.repeat(70));
}

// Clear Output Console
function clearOutput() {
    document.getElementById('output').innerHTML = '';
}