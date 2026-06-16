// App State
let releaseNotes = [];
let filteredNotes = [];
let activeFilter = 'all';
let searchQuery = '';
let selectedNoteId = null;

// DOM Elements
const elements = {
    refreshBtn: document.getElementById('refresh-btn'),
    refreshIcon: document.getElementById('refresh-icon'),
    lastUpdatedTime: document.getElementById('last-updated-time'),
    searchInput: document.getElementById('search-input'),
    clearSearch: document.getElementById('clear-search'),
    typeFilters: document.getElementById('type-filters'),
    timelineFlow: document.getElementById('timeline-flow'),
    loadingState: document.getElementById('loading-state'),
    errorState: document.getElementById('error-state'),
    errorMessage: document.getElementById('error-message'),
    retryBtn: document.getElementById('retry-btn'),
    emptyState: document.getElementById('empty-state'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    
    // Stats
    statTotal: document.querySelector('#stat-total .stat-value'),
    statFeatures: document.querySelector('#stat-features .stat-value'),
    statIssues: document.querySelector('#stat-issues .stat-value'),
    statOther: document.querySelector('#stat-other .stat-value'),
    
    // Share Modal
    shareModal: document.getElementById('share-modal'),
    closeModalBtn: document.getElementById('close-modal-btn'),
    cancelTweetBtn: document.getElementById('cancel-tweet-btn'),
    submitTweetBtn: document.getElementById('submit-tweet-btn'),
    tweetTextarea: document.getElementById('tweet-textarea'),
    modalUpdateBadge: document.getElementById('modal-update-badge'),
    modalUpdateDate: document.getElementById('modal-update-date'),
    modalUpdateTextPreview: document.getElementById('modal-update-text-preview'),
    charCounter: document.getElementById('char-counter'),
    tweetWarningBanner: document.getElementById('tweet-warning-banner'),
    toastContainer: document.getElementById('toast-container')
};

// Initialization
document.addEventListener('DOMContentLoaded', () => {
    // Initial fetch
    fetchReleaseNotes(false);
    
    // Event Listeners
    elements.refreshBtn.addEventListener('click', () => fetchReleaseNotes(true));
    elements.retryBtn.addEventListener('click', () => fetchReleaseNotes(true));
    elements.resetFiltersBtn.addEventListener('click', resetFilters);
    
    // Search
    elements.searchInput.addEventListener('input', handleSearch);
    elements.clearSearch.addEventListener('click', () => {
        elements.searchInput.value = '';
        handleSearch();
    });
    
    // Filter Pills
    elements.typeFilters.addEventListener('click', handleFilterClick);
    
    // Modal Close
    elements.closeModalBtn.addEventListener('click', closeTweetModal);
    elements.cancelTweetBtn.addEventListener('click', closeTweetModal);
    elements.shareModal.addEventListener('click', (e) => {
        if (e.target === elements.shareModal) closeTweetModal();
    });
    
    // Modal Text Area Input
    elements.tweetTextarea.addEventListener('input', updateCharCounter);
    
    // Modal Submit
    elements.submitTweetBtn.addEventListener('click', submitTweet);
    
    // Hashtags click
    document.querySelectorAll('.hashtag-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tag = btn.getAttribute('data-tag');
            insertTextAtCursor(elements.tweetTextarea, ` ${tag}`);
            updateCharCounter();
        });
    });
});

// Fetch API
async function fetchReleaseNotes(forceRefresh = false) {
    // Start Loading State
    setLoading(true);
    
    try {
        const url = `/api/release-notes${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`HTTP Error: ${response.status} - ${response.statusText}`);
        }
        
        const data = await response.json();
        
        if (data.status === 'error') {
            throw new Error(data.error || 'Server failed to process the request.');
        }
        
        releaseNotes = data.notes || [];
        
        // Update Metadata
        elements.lastUpdatedTime.textContent = formatDateString(data.last_updated) || 'Just now';
        
        // Show success toast
        if (forceRefresh) {
            showToast('Sync complete! Feed fetched successfully.', 'success');
        }
        
        // Process UI
        updateStats(releaseNotes);
        renderTimeline();
        
    } catch (error) {
        console.error('Fetch release notes error:', error);
        elements.errorMessage.textContent = error.message || 'Could not reach the server.';
        showToast('Sync failed. Please check network/server logs.', 'error');
        
        if (releaseNotes.length === 0) {
            setErrorState(true);
        }
    } finally {
        setLoading(false);
    }
}

// UI State Toggles
function setLoading(isLoading) {
    if (isLoading) {
        elements.refreshIcon.classList.add('spinning');
        elements.refreshBtn.disabled = true;
        elements.loadingState.style.display = 'flex';
        elements.timelineFlow.style.display = 'none';
        elements.errorState.style.display = 'none';
        elements.emptyState.style.display = 'none';
    } else {
        elements.refreshIcon.classList.remove('spinning');
        elements.refreshBtn.disabled = false;
        elements.loadingState.style.display = 'none';
    }
}

function setErrorState(isError) {
    if (isError) {
        elements.errorState.style.display = 'flex';
        elements.timelineFlow.style.display = 'none';
        elements.emptyState.style.display = 'none';
    } else {
        elements.errorState.style.display = 'none';
    }
}

// Render release notes
function renderTimeline() {
    // Filter the notes
    filteredNotes = releaseNotes.filter(note => {
        // Filter by search keyword
        const query = searchQuery.toLowerCase();
        const textMatch = !query || 
            note.content_text.toLowerCase().includes(query) || 
            note.type.toLowerCase().includes(query) ||
            note.date.toLowerCase().includes(query);
            
        if (!textMatch) return false;
        
        // Filter by category pill
        if (activeFilter === 'all') return true;
        
        const noteTypeLower = note.type.toLowerCase();
        if (activeFilter === 'feature') return noteTypeLower === 'feature';
        if (activeFilter === 'issue') return noteTypeLower === 'issue';
        
        // Other is everything else
        return noteTypeLower !== 'feature' && noteTypeLower !== 'issue';
    });
    
    // Handle empty state
    if (filteredNotes.length === 0) {
        elements.timelineFlow.style.display = 'none';
        elements.emptyState.style.display = 'flex';
        return;
    }
    
    elements.emptyState.style.display = 'none';
    elements.timelineFlow.innerHTML = '';
    
    // Group notes by date
    const groupedNotes = {};
    filteredNotes.forEach(note => {
        if (!groupedNotes[note.date]) {
            groupedNotes[note.date] = [];
        }
        groupedNotes[note.date].push(note);
    });
    
    // Build HTML stream
    Object.keys(groupedNotes).forEach(date => {
        const dateBlock = document.createElement('div');
        dateBlock.className = 'date-group';
        
        // Date Header
        const dateHeader = `
            <div class="date-header">
                <div class="date-badge">${date}</div>
                <div class="date-line"></div>
            </div>
        `;
        dateBlock.innerHTML = dateHeader;
        
        // Cards Grid
        const grid = document.createElement('div');
        grid.className = 'updates-grid';
        
        groupedNotes[date].forEach(note => {
            const card = document.createElement('div');
            const cardClass = getCardClassByType(note.type);
            const badgeClass = getBadgeClassByType(note.type);
            
            card.className = `update-card ${cardClass}`;
            
            card.innerHTML = `
                <div class="card-meta">
                    <span class="badge ${badgeClass}">
                        ${getIconByType(note.type)}
                        ${note.type}
                    </span>
                    <a href="${note.link}" target="_blank" rel="noopener noreferrer" class="card-link" title="View official release documentation">
                        <span>Docs</span>
                        <i class="fa-solid fa-arrow-up-right-from-square"></i>
                    </a>
                </div>
                <div class="card-content">
                    ${note.content_html}
                </div>
                <div class="card-actions">
                    <button class="btn btn-secondary btn-share" onclick="openTweetModal('${note.id}')">
                        <i class="fa-brands fa-x-twitter"></i>
                        <span>Tweet Update</span>
                    </button>
                </div>
            `;
            grid.appendChild(card);
        });
        
        dateBlock.appendChild(grid);
        elements.timelineFlow.appendChild(dateBlock);
    });
    
    elements.timelineFlow.style.display = 'block';
}

// Compute statistics and animate values
function updateStats(notes) {
    const total = notes.length;
    const features = notes.filter(n => n.type.toLowerCase() === 'feature').length;
    const issues = notes.filter(n => n.type.toLowerCase() === 'issue').length;
    const other = total - features - issues;
    
    animateNumber(elements.statTotal, total);
    animateNumber(elements.statFeatures, features);
    animateNumber(elements.statIssues, issues);
    animateNumber(elements.statOther, other);
}

// Animate numbers smoothly
function animateNumber(element, target) {
    let start = 0;
    const duration = 800; // ms
    const stepTime = 30; // ms
    const steps = Math.ceil(duration / stepTime);
    const stepVal = target / steps;
    
    const timer = setInterval(() => {
        start += stepVal;
        if (start >= target) {
            element.textContent = target;
            clearInterval(timer);
        } else {
            element.textContent = Math.floor(start);
        }
    }, stepTime);
}

// Search and filters handling
function handleSearch() {
    searchQuery = elements.searchInput.value.trim();
    if (searchQuery) {
        elements.clearSearch.style.display = 'block';
    } else {
        elements.clearSearch.style.display = 'none';
    }
    renderTimeline();
}

function handleFilterClick(e) {
    if (!e.target.classList.contains('filter-pill')) return;
    
    // Toggle active classes
    document.querySelectorAll('.filter-pill').forEach(pill => {
        pill.classList.remove('active');
    });
    e.target.classList.add('active');
    
    activeFilter = e.target.getAttribute('data-type');
    renderTimeline();
}

function resetFilters() {
    elements.searchInput.value = '';
    searchQuery = '';
    elements.clearSearch.style.display = 'none';
    
    document.querySelectorAll('.filter-pill').forEach(pill => {
        pill.classList.remove('active');
        if (pill.getAttribute('data-type') === 'all') {
            pill.classList.add('active');
        }
    });
    
    activeFilter = 'all';
    renderTimeline();
}

// Tweet Modal logic
window.openTweetModal = function(noteId) {
    const note = releaseNotes.find(n => n.id === noteId);
    if (!note) return;
    
    selectedNoteId = noteId;
    
    // Set preview details
    elements.modalUpdateBadge.textContent = note.type;
    elements.modalUpdateBadge.className = `preview-badge badge-${getBadgeClassSuffixByType(note.type)}`;
    elements.modalUpdateDate.textContent = note.date;
    elements.modalUpdateTextPreview.textContent = note.content_text;
    
    // Generate draft
    // Max tweet character count is 280
    // Formatting: "📢 BigQuery update ({date}): {content} #BigQuery #GoogleCloud {link}"
    const hashtagText = " #BigQuery #GoogleCloud";
    const headerText = `📢 BigQuery Update (${note.date}): `;
    const linkText = ` ${note.link}`;
    
    const baseLength = headerText.length + hashtagText.length + linkText.length;
    const availableContentLength = 280 - baseLength - 5; // offset buffer
    
    let contentText = note.content_text;
    if (contentText.length > availableContentLength) {
        contentText = contentText.substring(0, availableContentLength - 3) + "...";
    }
    
    const draftTweet = `${headerText}"${contentText}"${hashtagText}${linkText}`;
    
    elements.tweetTextarea.value = draftTweet;
    updateCharCounter();
    
    elements.shareModal.style.display = 'flex';
    elements.tweetTextarea.focus();
};

function closeTweetModal() {
    elements.shareModal.style.display = 'none';
    selectedNoteId = null;
}

function updateCharCounter() {
    const text = elements.tweetTextarea.value;
    const len = text.length;
    elements.charCounter.textContent = len;
    
    // Colorize counter based on length
    if (len > 280) {
        elements.charCounter.className = 'danger';
        elements.tweetWarningBanner.style.display = 'flex';
    } else if (len > 250) {
        elements.charCounter.className = 'warning';
        elements.tweetWarningBanner.style.display = 'none';
    } else {
        elements.charCounter.className = '';
        elements.tweetWarningBanner.style.display = 'none';
    }
}

function submitTweet() {
    const text = elements.tweetTextarea.value;
    if (!text.trim()) {
        showToast('Tweet content cannot be empty.', 'error');
        return;
    }
    
    const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(twitterUrl, '_blank', 'noopener,noreferrer');
    
    closeTweetModal();
    showToast('Redirecting to Twitter...', 'info');
}

// Helpers
function getCardClassByType(type) {
    const t = type.toLowerCase();
    if (t === 'feature') return 'feature-type';
    if (t === 'issue') return 'issue-type';
    if (t === 'deprecated') return 'deprecated-type';
    return '';
}

function getBadgeClassByType(type) {
    const t = type.toLowerCase();
    if (t === 'feature') return 'badge-feature';
    if (t === 'issue') return 'badge-issue';
    if (t === 'deprecated') return 'badge-deprecated';
    return 'badge-other';
}

function getBadgeClassSuffixByType(type) {
    const t = type.toLowerCase();
    if (t === 'feature') return 'feature';
    if (t === 'issue') return 'issue';
    if (t === 'deprecated') return 'deprecated';
    return 'other';
}

function getIconByType(type) {
    const t = type.toLowerCase();
    if (t === 'feature') return '<i class="fa-solid fa-circle-plus"></i>';
    if (t === 'issue') return '<i class="fa-solid fa-circle-exclamation"></i>';
    if (t === 'deprecated') return '<i class="fa-solid fa-ban"></i>';
    return '<i class="fa-solid fa-circle-info"></i>';
}

function formatDateString(dateStr) {
    if (!dateStr) return '';
    try {
        const [datePart, timePart] = dateStr.split(' ');
        const [y, m, d] = datePart.split('-');
        const [hr, min, sec] = timePart.split(':');
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return `${months[parseInt(m)-1]} ${parseInt(d)}, ${y} at ${hr}:${min}`;
    } catch (e) {
        return dateStr;
    }
}

function insertTextAtCursor(textarea, text) {
    const startPos = textarea.selectionStart;
    const endPos = textarea.selectionEnd;
    const originalText = textarea.value;
    
    textarea.value = originalText.substring(0, startPos) + text + originalText.substring(endPos, originalText.length);
    textarea.selectionStart = textarea.selectionEnd = startPos + text.length;
    textarea.focus();
}

// Toast System
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let iconClass = 'fa-circle-info';
    if (type === 'success') iconClass = 'fa-circle-check';
    if (type === 'error') iconClass = 'fa-triangle-exclamation';
    
    toast.innerHTML = `
        <i class="fa-solid ${iconClass}"></i>
        <span>${message}</span>
    `;
    
    elements.toastContainer.appendChild(toast);
    
    // Animate out and remove
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(10px) scale(0.9)';
        setTimeout(() => {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 300);
    }, 4000);
}
