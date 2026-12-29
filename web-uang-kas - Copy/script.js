(() => {
    const API_URL = "api.php";

    const state = {
        transactions: [],
        deleteTargetId: null,
    };

    const el = {
        serverWarning: document.getElementById("serverWarning"),
        totalSaldo: document.getElementById("totalSaldo"),
        totalMasuk: document.getElementById("totalMasuk"),
        totalKeluar: document.getElementById("totalKeluar"),
        totalTransaksiText: document.getElementById("totalTransaksiText"),
        kasForm: document.getElementById("kasForm"),
        tanggal: document.getElementById("tanggal"),
        kategori: document.getElementById("kategori"),
        keterangan: document.getElementById("keterangan"),
        jumlah: document.getElementById("jumlah"),
        searchInput: document.getElementById("searchInput"),
        filterJenis: document.getElementById("filterJenis"),
        filterBulan: document.getElementById("filterBulan"),
        transaksiBody: document.getElementById("transaksiBody"),
        btnExportCsv: document.getElementById("btnExportCsv"),
        editModal: document.getElementById("editModal"),
        editForm: document.getElementById("editForm"),
        editId: document.getElementById("editId"),
        editTanggal: document.getElementById("editTanggal"),
        editKategori: document.getElementById("editKategori"),
        editKeterangan: document.getElementById("editKeterangan"),
        editJumlah: document.getElementById("editJumlah"),
        btnCloseModal: document.getElementById("btnCloseModal"),
        btnCancelEdit: document.getElementById("btnCancelEdit"),
        closeModalBackdrop: document.getElementById("closeModalBackdrop"),
        deleteModal: document.getElementById("deleteModal"),
        deleteTargetName: document.getElementById("deleteTargetName"),
        btnCloseDelete: document.getElementById("btnCloseDelete"),
        btnCancelDelete: document.getElementById("btnCancelDelete"),
        closeDeleteBackdrop: document.getElementById("closeDeleteBackdrop"),
        btnConfirmDelete: document.getElementById("btnConfirmDelete"),
        toast: document.getElementById("toast"),
    };

    let toastTimer = null;

    function formatRupiah(value) {
        const number = Number(value) || 0;
        const prefix = number < 0 ? "-Rp " : "Rp ";
        return prefix + Math.abs(number).toLocaleString("id-ID");
    }

    function formatTanggal(dateStr) {
        if (!dateStr) return "-";
        const [year, month, day] = dateStr.split("-");
        if (!year || !month || !day) return dateStr;
        const bulan = [
            "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
            "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
        ];
        const monthLabel = bulan[Number(month) - 1] || month;
        return `${day} ${monthLabel} ${year}`;
    }

    function escapeHtml(str) {
        return String(str ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function showToast(message, isError = false) {
        clearTimeout(toastTimer);
        el.toast.textContent = message;
        el.toast.classList.toggle("toast-error", isError);
        el.toast.classList.remove("hidden");
        toastTimer = setTimeout(() => {
            el.toast.classList.add("hidden");
        }, 3000);
    }

    async function apiRequest(method, payload = null) {
        const options = {
            method,
            headers: {
                "Content-Type": "application/json",
            },
        };
        if (payload !== null) {
            options.body = JSON.stringify(payload);
        }

        const response = await fetch(API_URL, options);
        const contentType = response.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) {
            throw new Error("Server PHP tidak merespons JSON. Pastikan dibuka melalui server PHP.");
        }

        const result = await response.json();
        if (!response.ok || !result.success) {
            throw new Error(result.message || "Terjadi kesalahan pada server.");
        }
        return result;
    }

    function renderSummary(summary) {
        el.totalSaldo.textContent = formatRupiah(summary?.saldo ?? 0);
        el.totalMasuk.textContent = formatRupiah(summary?.pemasukan ?? 0);
        el.totalKeluar.textContent = formatRupiah(summary?.pengeluaran ?? 0);
        el.totalTransaksiText.textContent = `${summary?.count ?? 0} transaksi tercatat`;
    }

    function getFilteredTransactions() {
        const keyword = el.searchInput.value.trim().toLowerCase();
        const jenis = el.filterJenis.value;
        const bulan = el.filterBulan.value;

        return state.transactions.filter((item) => {
            if (jenis !== "semua" && item.jenis !== jenis) {
                return false;
            }
            if (bulan && !(item.tanggal || "").startsWith(bulan)) {
                return false;
            }
            if (keyword) {
                const haystack = `${item.kategori} ${item.keterangan}`.toLowerCase();
                if (!haystack.includes(keyword)) {
                    return false;
                }
            }
            return true;
        });
    }

    function renderTable() {
        const rows = getFilteredTransactions();

        if (rows.length === 0) {
            const emptyMsg = state.transactions.length === 0
                ? "Belum ada transaksi kas. Silakan catat transaksi pertama di sebelah kiri."
                : "Tidak ada transaksi yang cocok dengan filter.";
            el.transaksiBody.innerHTML = `<tr><td colspan="6" class="empty-state">${escapeHtml(emptyMsg)}</td></tr>`;
            return;
        }

        el.transaksiBody.innerHTML = rows.map((item) => {
            const isMasuk = item.jenis === "masuk";
            const badgeClass = isMasuk ? "badge-masuk" : "badge-keluar";
            const badgeLabel = isMasuk ? "Masuk" : "Keluar";
            const amountClass = isMasuk ? "amount-masuk" : "amount-keluar";
            const sign = isMasuk ? "+" : "-";

            return `
                <tr>
                    <td>${escapeHtml(formatTanggal(item.tanggal))}</td>
                    <td>${escapeHtml(item.kategori)}</td>
                    <td>${escapeHtml(item.keterangan)}</td>
                    <td><span class="badge ${badgeClass}">${badgeLabel}</span></td>
                    <td class="text-right ${amountClass}">${sign} ${escapeHtml(formatRupiah(item.jumlah))}</td>
                    <td class="text-center">
                        <div class="action-group">
                            <button type="button" class="btn btn-secondary btn-sm btn-edit" data-id="${escapeHtml(item.id)}">Edit</button>
                            <button type="button" class="btn btn-danger btn-sm btn-delete" data-id="${escapeHtml(item.id)}">Hapus</button>
                        </div>
                    </td>
                </tr>
            `;
        }).join("");
    }

    function applyServerPayload(result) {
        state.transactions = Array.isArray(result.data) ? result.data : [];
        renderSummary(result.summary || {});
        renderTable();
    }

    async function loadTransactions() {
        try {
            const result = await apiRequest("GET");
            el.serverWarning.classList.add("hidden");
            applyServerPayload(result);
        } catch (err) {
            el.serverWarning.classList.remove("hidden");
            el.transaksiBody.innerHTML = `<tr><td colspan="6" class="empty-state">${escapeHtml(err.message)}</td></tr>`;
            showToast(err.message, true);
        }
    }

    function openEditModal(id) {
        const item = state.transactions.find((t) => t.id === id);
        if (!item) return;

        el.editId.value = item.id;
        el.editTanggal.value = item.tanggal;
        el.editKategori.value = item.kategori;
        el.editKeterangan.value = item.keterangan;
        el.editJumlah.value = item.jumlah;

        const radios = document.querySelectorAll('input[name="editJenis"]');
        radios.forEach((radio) => {
            radio.checked = radio.value === item.jenis;
        });

        el.editModal.classList.remove("hidden");
    }

    function closeEditModal() {
        el.editModal.classList.add("hidden");
    }

    function openDeleteModal(id) {
        const item = state.transactions.find((t) => t.id === id);
        if (!item) return;

        state.deleteTargetId = id;
        el.deleteTargetName.textContent = `"${item.keterangan}" (${formatRupiah(item.jumlah)})`;
        el.deleteModal.classList.remove("hidden");
    }

    function closeDeleteModal() {
        state.deleteTargetId = null;
        el.deleteModal.classList.add("hidden");
    }

    function exportToCsv() {
        const rows = getFilteredTransactions();
        if (rows.length === 0) {
            showToast("Tidak ada data untuk diekspor.", true);
            return;
        }

        const header = ["Tanggal", "Kategori", "Keterangan", "Jenis", "Nominal"];
        const lines = [
            header.join(","),
            ...rows.map((item) => [
                item.tanggal,
                `"${String(item.kategori || "").replace(/"/g, '""')}"`,
                `"${String(item.keterangan || "").replace(/"/g, '""')}"`,
                item.jenis,
                item.jumlah,
            ].join(",")),
        ];

        const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `laporan-uang-kas-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        showToast("Laporan CSV berhasil diunduh.");
    }

    function bindEvents() {
        el.kasForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const jenis = document.querySelector('input[name="jenis"]:checked')?.value || "masuk";
            const payload = {
                jenis,
                tanggal: el.tanggal.value,
                kategori: el.kategori.value.trim(),
                keterangan: el.keterangan.value.trim(),
                jumlah: Number(el.jumlah.value),
            };

            if (!payload.tanggal || !payload.kategori || !payload.keterangan || !(payload.jumlah > 0)) {
                showToast("Mohon lengkapi semua kolom dengan benar.", true);
                return;
            }

            try {
                const result = await apiRequest("POST", payload);
                applyServerPayload(result);
                el.kategori.value = "";
                el.keterangan.value = "";
                el.jumlah.value = "";
                showToast("Transaksi berhasil disimpan.");
            } catch (err) {
                showToast(err.message, true);
            }
        });

        el.transaksiBody.addEventListener("click", (event) => {
            const editBtn = event.target.closest(".btn-edit");
            if (editBtn) {
                openEditModal(editBtn.dataset.id);
                return;
            }

            const deleteBtn = event.target.closest(".btn-delete");
            if (deleteBtn) {
                openDeleteModal(deleteBtn.dataset.id);
            }
        });

        el.editForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const jenis = document.querySelector('input[name="editJenis"]:checked')?.value || "masuk";
            const payload = {
                id: el.editId.value,
                jenis,
                tanggal: el.editTanggal.value,
                kategori: el.editKategori.value.trim(),
                keterangan: el.editKeterangan.value.trim(),
                jumlah: Number(el.editJumlah.value),
            };

            try {
                const result = await apiRequest("PUT", payload);
                applyServerPayload(result);
                closeEditModal();
                showToast("Transaksi berhasil diperbarui.");
            } catch (err) {
                showToast(err.message, true);
            }
        });

        el.btnConfirmDelete.addEventListener("click", async () => {
            if (!state.deleteTargetId) return;
            try {
                const result = await apiRequest("DELETE", { id: state.deleteTargetId });
                applyServerPayload(result);
                closeDeleteModal();
                showToast("Transaksi berhasil dihapus.");
            } catch (err) {
                showToast(err.message, true);
            }
        });

        el.searchInput.addEventListener("input", renderTable);
        el.filterJenis.addEventListener("change", renderTable);
        el.filterBulan.addEventListener("change", renderTable);
        el.btnExportCsv.addEventListener("click", exportToCsv);

        el.btnCloseModal.addEventListener("click", closeEditModal);
        el.btnCancelEdit.addEventListener("click", closeEditModal);
        el.closeModalBackdrop.addEventListener("click", closeEditModal);

        el.btnCloseDelete.addEventListener("click", closeDeleteModal);
        el.btnCancelDelete.addEventListener("click", closeDeleteModal);
        el.closeDeleteBackdrop.addEventListener("click", closeDeleteModal);

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape") {
                closeEditModal();
                closeDeleteModal();
            }
        });
    }

    function init() {
        if (window.location.protocol === "file:") {
            el.serverWarning.classList.remove("hidden");
        }
        el.tanggal.value = new Date().toISOString().slice(0, 10);
        bindEvents();
        loadTransactions();
    }

    init();
})();
