// Shared Admin Assignment & Work Progress Modal
(function () {
    const TEAM_MEMBERS = [
        { name: 'Aarif', phone: '+977 982-1939327' },
        { name: 'Nimesh Chaudhary', phone: '+977 982-4494665' },
        { name: 'Saurabh Bmsit', phone: '+977 982-0972727' },
        { name: 'Priyanshu Rajbanshi', phone: '+91 92298 05216' }
    ];

    function openAssignWorkModal({ currentAssignee = '', currentPhone = '', currentProgress = 25, onConfirm }) {
        let backdrop = document.getElementById('assignWorkModalBackdrop');
        if (backdrop) backdrop.remove();

        backdrop = document.createElement('div');
        backdrop.id = 'assignWorkModalBackdrop';
        backdrop.className = 'assign-modal-backdrop';

        const matchedPreset = TEAM_MEMBERS.find((m) => m.name === currentAssignee);
        const initialSelect = matchedPreset ? matchedPreset.name : (currentAssignee ? 'CUSTOM' : TEAM_MEMBERS[0].name);
        const initialProgress = Number.isFinite(Number(currentProgress)) && Number(currentProgress) > 0
            ? Number(currentProgress)
            : 25;

        backdrop.innerHTML = `
            <div class="assign-modal-card" role="dialog" aria-modal="true" aria-labelledby="assignModalTitle">
                <h3 id="assignModalTitle">👷 Assign Responsible Person & Progress</h3>
                <p class="assign-modal-sub">Select who is handling this issue so citizens can track progress and contact them.</p>

                <label for="assignMemberSelect">Responsible Person</label>
                <select id="assignMemberSelect">
                    ${TEAM_MEMBERS.map((m) => `
                        <option value="${m.name}" ${initialSelect === m.name ? 'selected' : ''}>
                            ${m.name} (${m.phone})
                        </option>
                    `).join('')}
                    <option value="CUSTOM" ${initialSelect === 'CUSTOM' ? 'selected' : ''}>Other (Enter manually)</option>
                </select>

                <div id="assignCustomFields" style="display: ${initialSelect === 'CUSTOM' ? 'block' : 'none'}; margin-top: 10px;">
                    <label for="assignCustomName">Person Name</label>
                    <input type="text" id="assignCustomName" value="${initialSelect === 'CUSTOM' ? currentAssignee : ''}" placeholder="Enter full name">
                    <label for="assignCustomPhone" style="margin-top: 8px;">Phone Number</label>
                    <input type="text" id="assignCustomPhone" value="${initialSelect === 'CUSTOM' ? currentPhone : ''}" placeholder="e.g. +91 98765 43210">
                </div>

                <label for="assignProgressRange" style="margin-top: 12px;">
                    Work Completed: <strong id="assignProgressLabel">${initialProgress}%</strong>
                </label>
                <input type="range" id="assignProgressRange" min="10" max="95" step="5" value="${initialProgress}">

                <div class="assign-modal-actions">
                    <button type="button" id="assignCancelBtn" class="assign-btn-cancel">Cancel</button>
                    <button type="button" id="assignConfirmBtn" class="assign-btn-save">Save & Mark In Progress</button>
                </div>
            </div>
        `;

        document.body.appendChild(backdrop);

        const selectEl = document.getElementById('assignMemberSelect');
        const customBox = document.getElementById('assignCustomFields');
        const customName = document.getElementById('assignCustomName');
        const customPhone = document.getElementById('assignCustomPhone');
        const rangeEl = document.getElementById('assignProgressRange');
        const rangeLabel = document.getElementById('assignProgressLabel');
        const cancelBtn = document.getElementById('assignCancelBtn');
        const confirmBtn = document.getElementById('assignConfirmBtn');

        selectEl.addEventListener('change', () => {
            customBox.style.display = selectEl.value === 'CUSTOM' ? 'block' : 'none';
        });

        rangeEl.addEventListener('input', () => {
            rangeLabel.textContent = `${rangeEl.value}%`;
        });

        cancelBtn.addEventListener('click', () => backdrop.remove());
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) backdrop.remove();
        });

        confirmBtn.addEventListener('click', async () => {
            let name = '';
            let phone = '';
            if (selectEl.value === 'CUSTOM') {
                name = customName.value.trim();
                phone = customPhone.value.trim();
                if (!name) {
                    alert('Please enter the responsible person name.');
                    customName.focus();
                    return;
                }
            } else {
                const chosen = TEAM_MEMBERS.find((m) => m.name === selectEl.value) || TEAM_MEMBERS[0];
                name = chosen.name;
                phone = chosen.phone;
            }

            const progress = Number(rangeEl.value) || 25;
            backdrop.remove();
            if (typeof onConfirm === 'function') {
                await onConfirm({ assigned_to: name, assigned_phone: phone, work_progress: progress });
            }
        });
    }

    window.openAssignWorkModal = openAssignWorkModal;
})();
