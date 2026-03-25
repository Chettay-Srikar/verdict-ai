const STATE = {
    view: 'landing', // 'landing', 'setup', 'courtroom', 'sgds'
    setup: {
        caseType: null,
        role: null,
        difficulty: 'Intermediate',
        sectionTimeLimit: 5
    },
    phases: [
        'Case Briefing',
        'Opening Stat',
        'Examination',
        'Cross-Exam',
        'Objections',
        'Closing Args',
        'Verdict'
    ],
    currentPhaseIndex: 0,
    phaseStartTime: null,
    chat: [],
    sgdsChat: [],
    evidence: [],
    showFeedbackModal: false,
    feedbackText: '',
    isRecording: false,
    recordingBaseText: '',
    currentAudio: null,
    currentPlayingBtn: null,
    trialStartTime: null,
    trialTimerInterval: null,
    isLiveTalk: false,
    abortControllers: { gemini: null, murf: null }
};

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const recognition = SpeechRecognition ? new SpeechRecognition() : null;
let liveTalkSilenceTimer = null;

if (recognition) {
    recognition.continuous = true;
    recognition.interimResults = true;
    
    recognition.onresult = function(event) {
        let finalTranscript = '';
        let interimTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) {
                finalTranscript += event.results[i][0].transcript;
            } else {
                interimTranscript += event.results[i][0].transcript;
            }
        }
        
        let inputId = STATE.view === 'sgds' ? 'sgdsUserInput' : 'userInput';
        const input = document.getElementById(inputId);
        if (input) {
            if (STATE.isLiveTalk && (finalTranscript.trim() || interimTranscript.trim())) {
                // Abort any ongoing AI generation or audio fetching
                if (STATE.abortControllers.gemini) {
                    STATE.abortControllers.gemini.abort();
                    STATE.abortControllers.gemini = null;
                }
                if (STATE.abortControllers.murf) {
                    STATE.abortControllers.murf.abort();
                    STATE.abortControllers.murf = null;
                }
                
                // Stop audio if playing
                if (STATE.currentAudio) {
                    STATE.currentAudio.pause();
                    STATE.currentAudio.currentTime = 0;
                    if (STATE.currentPlayingBtn) {
                        STATE.currentPlayingBtn.innerHTML = '<i data-lucide="volume-2" width="12"></i> PLAY AUDIO';
                        lucide.createIcons();
                    }
                    STATE.currentAudio = null;
                    STATE.currentPlayingBtn = null;
                }
            }

            if (finalTranscript) {
                input.value = (STATE.recordingBaseText + ' ' + finalTranscript).trim();
                STATE.recordingBaseText = input.value;
                
                if (STATE.isLiveTalk) {
                    clearTimeout(liveTalkSilenceTimer);
                    liveTalkSilenceTimer = setTimeout(() => {
                        if (input.value.trim().length > 0) {
                            if (STATE.view === 'sgds') {
                                sendSgdsMessage();
                            } else {
                                sendArgument('argument');
                            }
                        }
                    }, 800);
                }
            } else {
                input.value = (STATE.recordingBaseText + ' ' + interimTranscript).trim();
                if (STATE.isLiveTalk) {
                    clearTimeout(liveTalkSilenceTimer);
                }
            }
        }
    };
    
    recognition.onend = function() {
        if (STATE.isRecording || STATE.isLiveTalk) {
            try { recognition.start(); } catch(e){}
        } else {
            updateMicIcon();
        }
    };
}

function updateMicIcon() {
    const micBtn = document.getElementById(STATE.view === 'sgds' ? 'sgdsMicBtn' : 'micBtn');
    if (micBtn) {
        if (STATE.isRecording) {
            micBtn.style.color = "var(--accent-red)";
            micBtn.innerHTML = '<i data-lucide="mic" width="16" class="spin"></i>';
        } else {
            micBtn.style.color = "var(--text-secondary)";
            micBtn.innerHTML = '<i data-lucide="mic" width="16"></i>';
        }
        lucide.createIcons();
    }
}

function toggleRecording() {
    if (!recognition) return alert("Speech recognition is not supported in this browser. Try Chrome or Edge.");
    
    const input = document.getElementById(STATE.view === 'sgds' ? 'sgdsUserInput' : 'userInput');

    if (STATE.isRecording) {
        STATE.isRecording = false;
        recognition.stop();
        updateMicIcon();
    } else {
        if (STATE.isLiveTalk) toggleLiveTalk(); 
        STATE.recordingBaseText = input ? input.value : '';
        STATE.isRecording = true;
        try { recognition.start(); } catch(e){}
        updateMicIcon();
    }
}

function toggleLiveTalk() {
    if (!recognition) return alert("Speech recognition not supported.");
    
    if (STATE.isLiveTalk) {
        STATE.isLiveTalk = false;
        clearInterval(liveTalkSilenceTimer);
        recognition.stop();
    } else {
        if (STATE.isRecording) toggleRecording(); 
        STATE.isLiveTalk = true;
        const input = document.getElementById(STATE.view === 'sgds' ? 'sgdsUserInput' : 'userInput');
        STATE.recordingBaseText = input ? input.value : '';
        try { recognition.start(); } catch(e){}
    }
    render();
}

const appContainer = document.getElementById('app');

function render() {
    let html = '';
    if (STATE.view === 'landing') {
        html = renderLanding();
    } else if (STATE.view === 'setup') {
        html = renderSetup();
    } else if (STATE.view === 'courtroom') {
        html = renderCourtroom();
    } else if (STATE.view === 'sgds') {
        html = renderSgds();
    }

    if (STATE.showFeedbackModal) {
        html += renderFeedbackModal();
    }

    appContainer.innerHTML = html;
    attachEventListeners();
    lucide.createIcons();
}

function renderFeedbackModal() {
    let formattedText = STATE.feedbackText
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        .replace(/\n/g, '<br/>');

    return `
        <div style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.9); display:flex; align-items:center; justify-content:center; z-index:9999; padding:2rem;">
            <div style="background:var(--bg-elevated); border:1px solid var(--gold); padding:2rem; width:100%; max-width:800px; max-height:85vh; overflow-y:auto; border-radius:8px; box-shadow:0 0 40px rgba(212,175,55,0.2);">
                <h2 style="font-family:'Cinzel',serif; color:var(--gold); margin-bottom:1.5rem; text-align:center;">TRIAL VERDICT & FEEDBACK</h2>
                <div style="color:var(--text-primary); font-size:1rem; line-height:1.7; margin-bottom:2.5rem; text-align:left;">
                    ${formattedText}
                </div>
                <div style="display:flex; justify-content:center; gap:1rem;">
                    <button class="btn-primary" style="padding:0.75rem 1.5rem; font-size:0.9rem;" onclick="closeFeedback()">RETURN TO MENU</button>
                    ${STATE.feedbackText.includes("Analyzing") ? '' : '<button class="btn-secondary" style="padding:0.75rem 1.5rem; font-size:0.9rem;" onclick="closeFeedback(true)">CONTINUE TRIAL</button>'}
                </div>
            </div>
        </div>
    `;
}

function closeFeedback(resume = false) {
    STATE.showFeedbackModal = false;
    if (!resume) setView('landing');
    else render();
}

function renderLanding() {
    return `
        <div class="landing-container" style="position:relative; overflow:hidden;">
            <div class="thunder thunder-1"><i data-lucide="zap" width="28" fill="var(--gold)"></i></div>
            <div class="thunder thunder-2"><i data-lucide="zap" width="20" fill="var(--gold)"></i></div>
            <div class="thunder thunder-3"><i data-lucide="zap" width="26" fill="var(--gold)"></i></div>
            <div class="thunder thunder-4"><i data-lucide="zap" width="18" fill="var(--gold)"></i></div>

            <div class="logo-icon" style="font-size: 5rem; user-select: none;">⚖️</div>
            <div class="subtitle">AI Courtroom Simulation Platform</div>
            <h1 class="main-title">VERDICT</h1>
            <div class="tagline">JUSTICE • INTELLIGENCE • DRAMA</div>
            <p class="description">
                Step inside the most immersive AI-powered legal arena ever built. Every case is unique.<br/>
                Every argument is real. Every verdict is earned.
            </p>
            
            <div class="flex gap-4 mb-8" style="gap: 1rem; margin-bottom: 2rem;">
                <div class="btn-secondary flex items-center gap-2" style="color:var(--gold)"><i data-lucide="scale" width="16"></i> JUDGE</div>
                <div class="btn-secondary flex items-center gap-2" style="color:var(--color-prosecution)"><span class="card-icon-sphere sphere-red" style="width:12px;height:12px"></span> PROSECUTION</div>
                <div class="btn-secondary flex items-center gap-2" style="color:var(--color-defense)"><span class="card-icon-sphere sphere-blue" style="width:12px;height:12px"></span> DEFENSE</div>
                <div class="btn-secondary flex items-center gap-2" style="color:var(--color-witness)"><i data-lucide="eye" width="16"></i> WITNESS</div>
            </div>

            <div style="display:flex; gap:1rem; margin-bottom:1rem; flex-wrap:wrap; justify-content:center;">
                <button class="btn-primary flex items-center justify-center gap-2" style="font-size:1.1rem; padding:1rem 2rem;" onclick="setView('setup')">
                    <i data-lucide="users"></i> ENTER THE COURTROOM
                </button>
                <button class="btn-secondary flex items-center justify-center gap-2" style="border-color:var(--gold); color:var(--gold); font-family:'Cinzel',serif; font-weight:700; font-size:1.1rem; padding:1rem 2rem; background:rgba(212,175,55,0.05);" onclick="setView('sgds')">
                    <i data-lucide="messages-square"></i> TALK TO SGDS
                </button>
            </div>

            <div class="stats-row">
                <div class="stat-item">
                    <div class="stat-value">12,847</div>
                    <div class="stat-label">Cases Tried</div>
                </div>
                <div class="stat-item">
                    <div class="stat-value">98.3%</div>
                    <div class="stat-label">Realism Score</div>
                </div>
                <div class="stat-item">
                    <div class="stat-value">4</div>
                    <div class="stat-label">Case Categories</div>
                </div>
                <div class="stat-item">
                    <div class="stat-value">AI</div>
                    <div class="stat-label">Powered Engine</div>
                </div>
            </div>
        </div>
    `;
}

function renderSetup() {
    return `
        <div class="header-bar">
            <div class="header-logo"><i data-lucide="scale"></i> VERDICT</div>
            <div class="header-tag">CASE CONFIGURATION</div>
        </div>
        <div class="setup-container">
            
            <h2 class="section-title">Select Case Type</h2>
            <div class="card-grid">
                <div class="selection-card ${STATE.setup.caseType === 'Criminal' ? 'selected' : ''}" onclick="setSetup('caseType', 'Criminal')">
                    <div class="card-icon" style="font-size: 24px; filter: grayscale(1);">🔪</div>
                    <div class="card-title">Criminal</div>
                </div>
                <div class="selection-card ${STATE.setup.caseType === 'Civil' ? 'selected' : ''}" onclick="setSetup('caseType', 'Civil')">
                    <div class="card-icon"><i data-lucide="scale" style="color:var(--gold); width:24px; height:24px"></i></div>
                    <div class="card-title">Civil</div>
                </div>
                <div class="selection-card ${STATE.setup.caseType === 'Corporate' ? 'selected' : ''}" onclick="setSetup('caseType', 'Corporate')">
                    <div class="card-icon"><i data-lucide="building" style="color:#93c5fd; width:24px; height:24px"></i></div>
                    <div class="card-title">Corporate</div>
                </div>
                <div class="selection-card ${STATE.setup.caseType === 'Cybercrime' ? 'selected' : ''}" onclick="setSetup('caseType', 'Cybercrime')">
                    <div class="card-icon"><i data-lucide="laptop" style="color:#6ee7b7; width:24px; height:24px"></i></div>
                    <div class="card-title">Cybercrime</div>
                </div>
            </div>

            <h2 class="section-title">Choose Your Role</h2>
            <div class="card-grid">
                <div class="selection-card ${STATE.setup.role === 'Defense' ? 'selected' : ''}" onclick="setSetup('role', 'Defense')">
                    <div class="card-icon"><div class="card-icon-sphere sphere-blue"></div></div>
                    <div class="card-title">Defense</div>
                    <div class="card-desc">Protect the defendant</div>
                </div>
                <div class="selection-card ${STATE.setup.role === 'Prosecution' ? 'selected' : ''}" onclick="setSetup('role', 'Prosecution')">
                    <div class="card-icon"><div class="card-icon-sphere sphere-red"></div></div>
                    <div class="card-title">Prosecution</div>
                    <div class="card-desc">Prove guilt beyond doubt</div>
                </div>
                <div class="selection-card ${STATE.setup.role === 'Judge' ? 'selected' : ''}" onclick="setSetup('role', 'Judge')">
                    <div class="card-icon"><i data-lucide="scale" style="color:var(--gold); width:24px; height:24px"></i></div>
                    <div class="card-title">Judge</div>
                    <div class="card-desc">Preside over proceedings</div>
                </div>
                <div class="selection-card ${STATE.setup.role === 'Witness' ? 'selected' : ''}" onclick="setSetup('role', 'Witness')">
                    <div class="card-icon"><i data-lucide="eye" style="color:var(--color-witness); width:24px; height:24px"></i></div>
                    <div class="card-title">Witness</div>
                    <div class="card-desc">Testify under oath</div>
                </div>
            </div>

            <h2 class="section-title">Difficulty Level</h2>
            <div class="difficulty-row">
                <button class="diff-btn ${STATE.setup.difficulty === 'Beginner' ? 'selected' : ''}" onclick="setSetup('difficulty', 'Beginner')">Beginner</button>
                <button class="diff-btn ${STATE.setup.difficulty === 'Intermediate' ? 'selected' : ''}" onclick="setSetup('difficulty', 'Intermediate')">Intermediate</button>
                <button class="diff-btn ${STATE.setup.difficulty === 'Expert' ? 'selected' : ''}" onclick="setSetup('difficulty', 'Expert')">Expert</button>
            </div>

            <h2 class="section-title">Set Timer For Each Section</h2>
            <div class="difficulty-row" style="margin-bottom: 2rem; align-items: center; justify-content: flex-start; gap: 10px;">
                <input type="number" id="sectionTimeInput" class="input-box" style="width:80px; text-align:center; padding: 0.5rem; background: var(--bg-panel); color: white; border: 1px solid var(--border-light);" value="${STATE.setup.sectionTimeLimit}" onchange="setSetup('sectionTimeLimit', parseInt(this.value) || 1)" min="1">
                <span style="color:var(--text-secondary);">minutes</span>
            </div>

            <div class="setup-actions">
                <button class="btn-secondary flex items-center gap-2" style="padding:0.5rem 1rem; font-size:0.8rem;" onclick="setView('landing')">
                    <i data-lucide="arrow-left" width="16"></i> BACK
                </button>
                <button class="btn-primary flex items-center gap-2" style="padding:0.75rem 2rem; font-size:1rem;" onclick="startCourtroom()">
                    <i data-lucide="users" width="16"></i> COMMENCE PROCEEDINGS
                </button>
            </div>
            
        </div>
    `;
}

function renderCourtroom() {
    let timerValue = '00:00';
    if (STATE.phaseStartTime && STATE.view === 'courtroom') {
        const timeLimitSecs = (STATE.setup.sectionTimeLimit || 5) * 60;
        const diff = Math.floor((Date.now() - STATE.phaseStartTime) / 1000);
        let remaining = timeLimitSecs - diff;
        if (remaining < 0) remaining = 0;
        const mins = Math.floor(remaining / 60).toString().padStart(2, '0');
        const secs = (remaining % 60).toString().padStart(2, '0');
        timerValue = `${mins}:${secs}`;
    }

    let timelineHtml = STATE.phases.map((p, i) => {
        return '<div class="tl-step ' + (i === STATE.currentPhaseIndex ? 'active' : '') + '">' + p + '</div>';
    }).join('');

    return `
        <div class="header-bar justify-between">
            <div class="header-logo"><i data-lucide="scale"></i> VERDICT</div>
            <div class="header-tag" style="margin:0;">STATE v. ROHIT SHARMA</div>
            <div class="flex items-center gap-4 text-gold" style="font-family:'Cinzel', serif; font-weight:700;">
                <span class="text-secondary text-sm">TIME ELAPSED</span>
                <span id="trialTimer">${timerValue}</span>
            </div>
        </div>
        
        <div class="courtroom-layout">
            <!-- Left Sidebar -->
            <div class="sidebar-left">
                <div class="sidebar-title">PARTICIPANTS</div>
                
                <div class="participant-card">
                    <i data-lucide="scale" class="pc-indicator" style="color:var(--gold)"></i>
                    <div class="pc-role">Judge</div>
                    <div class="pc-name">Hon. Anjali Sharma</div>
                    <div class="pc-status text-muted">Standby</div>
                </div>

                <div class="participant-card active" style="border-left-color: var(--color-prosecution);">
                    <div class="pc-indicator sphere-red" style="box-shadow:none;"></div>
                    <div class="pc-role">Prosecution</div>
                    <div class="pc-name">P.P. Vikram Singh</div>
                    <div class="pc-status text-gold">Speaking</div>
                </div>

                <div class="participant-card" style="border-left-color: var(--color-defense);">
                    <div class="pc-indicator sphere-blue" style="box-shadow:none;"></div>
                    <div class="pc-role">Defense</div>
                    <div class="pc-name">Atty. Priya Patel</div>
                    <div class="pc-status text-muted">Standby</div>
                </div>
                
                <div class="participant-card">
                    <i data-lucide="eye" class="pc-indicator" style="color:var(--color-witness)"></i>
                    <div class="pc-role">Witness</div>
                    <div class="pc-name">Inspector Rajesh Kumar</div>
                    <div class="pc-status text-muted">Standby</div>
                </div>

                <div style="margin-top: auto; padding-top: 1rem;">
                    <button class="btn-secondary w-full flex items-center justify-center gap-2" style="font-size:0.75rem; padding:0.5rem;" onclick="setView('landing')" title="Return to Home">
                        <i data-lucide="home" width="14"></i> RETURN HOME
                    </button>
                </div>
            </div>

            <!-- Main Arena -->
            <div class="main-arena">
                <div class="timeline-header">
                    ${timelineHtml}
                </div>

                <div class="transcript-area" id="transcript">
                    <div class="system-msg">
                        <i data-lucide="users" style="margin-right:8px; vertical-align:middle;"></i>
                        ALL RISE — STATE v. ROHIT SHARMA — FIRST DEGREE MURDER
                    </div>
                    
                    <div class="system-msg" style="background:transparent; border-color:transparent; padding:0;">
                        THE HONORABLE COURT IS NOW IN SESSION. BE SEATED.
                    </div>

                    <div class="dialogue-box">
                        <i data-lucide="scale" style="position:absolute; left:-18px; top:20px; color:var(--gold); background:var(--bg-base)"></i>
                        <div class="d-header">
                            <div class="d-name" style="color:var(--gold)">Hon. Anjali Sharma</div>
                        </div>
                        <div class="d-text">
                            This court is now in session for the matter of STATE v. ROHIT SHARMA, on the charge of First Degree Murder. Both counsel are present. We will now hear opening statements. Prosecution, you may proceed.
                        </div>
                    </div>

                    ${STATE.chat.map(msg => renderMessage(msg)).join('')}
                </div>

                <div class="input-area" style="align-items:center;">
                    <button class="btn-secondary" id="liveTalkBtn" style="padding: 0 1rem; height:50px; border-color: ${STATE.isLiveTalk ? 'var(--gold)' : 'var(--border-light)'}; color: ${STATE.isLiveTalk ? 'var(--gold)' : 'var(--text-secondary)'}; margin-right:0.5rem;" onclick="toggleLiveTalk()" title="Live Talk (Hands-Free Mode)">
                        <i data-lucide="radio" width="16" ${STATE.isLiveTalk ? 'class="spin"' : ''}></i>
                    </button>
                    <button class="btn-secondary" id="micBtn" style="padding: 0 1rem; height:50px; border-color:var(--border-light); color: ${STATE.isRecording ? 'var(--accent-red)' : 'var(--text-secondary)'}; margin-right:0.5rem;" onclick="toggleRecording()" title="Record Voice">
                        <i data-lucide="mic" width="16" ${STATE.isRecording ? 'class="spin"' : ''}></i>
                    </button>
                    <textarea class="input-box" id="userInput" placeholder="${STATE.isLiveTalk ? 'Listening for your argument natively...' : 'State your argument, objection, or response...'}" onkeydown="handleInput(event)"></textarea>
                    <button class="btn-object" style="height:50px; margin-left:1rem; border-radius:4px;" onclick="sendArgument('objection')" title="Object"><i data-lucide="alert-triangle" width="16"></i></button>
                    <button class="btn-argue" style="height:50px; margin-left:0.5rem; border-radius:4px;" onclick="sendArgument('argument')">ARGUE <i data-lucide="play" width="16" fill="black"></i></button>
                    <button class="btn-argue" style="height:50px; margin-left:0.5rem; background:#ef4444; border-radius:4px;" onclick="endTrial()" title="End Trial & Evaluate Performance"><i data-lucide="stop-circle" width="16" fill="black"></i></button>
                </div>
            </div>

            <!-- Right Sidebar -->
            <div class="sidebar-right">
                <div class="tabs-header">
                    <div class="tab active">Evidence</div>
                    <div class="tab">Analytics</div>
                    <div class="tab">Jury</div>
                </div>
                <div class="evidence-list">
                    <div class="evidence-item">
                        <div class="ev-label">Exhibit A</div>
                        <div class="ev-title">Toxicology Report</div>
                        <div class="flex justify-between" style="font-size:0.65rem; color:#888;"><span>Impact</span><span>78%</span></div>
                        <div class="ev-bar-container"><div class="ev-bar" style="width:78%"></div></div>
                    </div>
                    <div class="evidence-item">
                        <div class="ev-label">Exhibit B</div>
                        <div class="ev-title">Hotel Receipt (Alibi)</div>
                        <div class="flex justify-between" style="font-size:0.65rem; color:#888;"><span>Impact</span><span>45%</span></div>
                        <div class="ev-bar-container"><div class="ev-bar" style="width:45%; background:var(--color-defense)"></div></div>
                    </div>
                    <div class="evidence-item">
                        <div class="ev-label">Exhibit C</div>
                        <div class="ev-title">Financial Records</div>
                        <div class="flex justify-between" style="font-size:0.65rem; color:#888;"><span>Impact</span><span>85%</span></div>
                        <div class="ev-bar-container"><div class="ev-bar" style="width:85%"></div></div>
                    </div>
                    <div class="evidence-item">
                        <div class="ev-label">Exhibit D</div>
                        <div class="ev-title">CCTV Timestamp</div>
                        <div class="flex justify-between" style="font-size:0.65rem; color:#888;"><span>Impact</span><span>72%</span></div>
                        <div class="ev-bar-container"><div class="ev-bar" style="width:72%"></div></div>
                    </div>

                    <div style="padding-top:2rem;">
                        <label class="btn-secondary w-full flex items-center justify-center gap-2" style="cursor:pointer; text-align:center;">
                            <i data-lucide="plus" width="16"></i> SUBMIT MEDIA
                            <input type="file" accept="image/*,video/*" style="display:none" onchange="submitEvidence(event)">
                        </label>
                    </div>
                </div>
            </div>
        </div>
    `;
}

function renderMessage(msg, index) {
    let roleClass = '';
    let iconHTML = '';
    let nameColor = '';

    if (msg.role === 'Defense') {
        roleClass = 'defense';
        iconHTML = '<div class="card-icon-sphere sphere-blue" style="position:absolute; left:-18px; top:20px; width:20px; height:20px; border:4px solid var(--bg-base)"></div>';
        nameColor = 'var(--color-defense)';
    } else if (msg.role === 'Prosecution') {
        roleClass = 'prosecution';
        iconHTML = '<div class="card-icon-sphere sphere-red" style="position:absolute; left:-18px; top:20px; width:20px; height:20px; border:4px solid var(--bg-base)"></div>';
        nameColor = 'var(--color-prosecution)';
    } else if (msg.role === 'Witness') {
        iconHTML = '<i data-lucide="eye" style="position:absolute; left:-18px; top:20px; color:var(--color-witness); background:var(--bg-base)"></i>';
        nameColor = 'var(--color-witness)';
    } else {
        iconHTML = '<i data-lucide="scale" style="position:absolute; left:-18px; top:20px; color:var(--gold); background:var(--bg-base)"></i>';
        nameColor = 'var(--gold)';
    }

    const audioButton = msg.isAi ? `<div style="margin-top:0.5rem;"><button class="btn-secondary" style="padding:0.25rem 0.5rem; font-size:0.6rem; display:flex; gap:0.25rem; align-items:center;" onclick="playVoice('${index}')" id="audio-btn-${index}"><i data-lucide="volume-2" width="12"></i> PLAY AUDIO</button></div>` : '';

    return `
        <div class="dialogue-box ${roleClass}">
            ${iconHTML}
            <div class="d-header">
                <div class="d-name" style="color:${nameColor}">${msg.name}</div>
            </div>
            <div class="d-text" id="msg-text-${index}">${msg.text}</div>
            ${audioButton}
        </div>
    `;
}

function setView(view) {
    STATE.view = view;
    render();
}

function setSetup(key, value) {
    STATE.setup[key] = value;
    render();
}

function startCourtroom() {
    if (!STATE.setup.role || !STATE.setup.caseType) {
        alert("Please select a Case Type and Role to commence proceedings.");
        return;
    }

    // Add initial AI prompt based on role
    STATE.chat = [];
    if (STATE.setup.role === 'Defense') {
        STATE.chat.push({
            role: 'Prosecution',
            name: 'P.P. Vikram Singh',
            text: 'Your Honor, the evidence will show unequivocally that the defendant acted with malice aforethought. We will prove guilt beyond a reasonable doubt.',
            isAi: true
        });
    } else if (STATE.setup.role === 'Prosecution') {
        STATE.chat.push({
            role: 'Defense',
            name: 'Atty. Priya Patel',
            text: 'Your Honor, my client maintains his absolute innocence. This is a case of circumstantial evidence and a rush to judgment.',
            isAi: true
        });
    }

    setView('courtroom');
    
    STATE.phaseStartTime = Date.now();
    STATE.currentPhaseIndex = 0;
    if (STATE.trialTimerInterval) clearInterval(STATE.trialTimerInterval);
    STATE.trialTimerInterval = setInterval(updateTimer, 1000);

    setTimeout(() => {
        const transcript = document.getElementById('transcript');
        if (transcript) transcript.scrollTop = transcript.scrollHeight;
    }, 100);
}

function updateTimer() {
    const timerEl = document.getElementById('trialTimer');
    if (!timerEl || STATE.view !== 'courtroom') {
        if (STATE.trialTimerInterval) clearInterval(STATE.trialTimerInterval);
        return;
    }
    if (!STATE.phaseStartTime) return;

    const timeLimitSecs = (STATE.setup.sectionTimeLimit || 5) * 60;
    const diff = Math.floor((Date.now() - STATE.phaseStartTime) / 1000);
    let remaining = timeLimitSecs - diff;

    if (remaining <= 0) {
        remaining = 0;
        nextPhase();
        return;
    }

    const mins = Math.floor(remaining / 60).toString().padStart(2, '0');
    const secs = (remaining % 60).toString().padStart(2, '0');
    timerEl.innerText = `${mins}:${secs}`;
}

function nextPhase() {
    if (STATE.currentPhaseIndex < STATE.phases.length - 1) {
        STATE.currentPhaseIndex++;
        STATE.phaseStartTime = Date.now();
        render();
        
        const t = document.getElementById('transcript');
        if (t) t.scrollTop = t.scrollHeight;
    } else {
        if (STATE.trialTimerInterval) clearInterval(STATE.trialTimerInterval);
        endTrial();
    }
}

function handleInput(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendArgument('argument');
    }
}

async function generateGeminiResponse(systemPrompt, userMessages) {
    const url = '/api/gemini';

    let transcriptText = "Courtroom Transcript:\n\n";
    let partsArray = [];

    if (userMessages.length === 0) {
        transcriptText += "The proceedings are beginning.";
    } else {
        userMessages.forEach(m => {
            transcriptText += `[${m.name}]: ${m.text}\n\n`;
            if (m.evidenceRef !== undefined && STATE.evidence && STATE.evidence[m.evidenceRef]) {
                const ev = STATE.evidence[m.evidenceRef];
                partsArray.push({ text: transcriptText });
                transcriptText = ""; // reset for next segments
                partsArray.push({
                    inlineData: {
                        mimeType: ev.mimeType,
                        data: ev.data
                    }
                });
            }
        });
    }

    transcriptText += "\n[End of Transcript]\nPlease provide your response or evaluation.";
    if (transcriptText) {
        partsArray.push({ text: transcriptText });
    }

    const contents = [{
        role: 'user',
        parts: partsArray
    }];

    STATE.abortControllers.gemini = new AbortController();

    try {
        const response = await fetch(url, {
            method: 'POST',
            signal: STATE.abortControllers.gemini.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: contents
            })
        });

        const data = await response.json();
        
        // Reset controller on success
        if (STATE.abortControllers.gemini) {
            STATE.abortControllers.gemini = null;
        }

        if (data.error) throw new Error(data.error.message || "Unknown API Error");
        return data.candidates[0].content.parts[0].text;
    } catch (err) {
        if (err.name === 'AbortError') {
            console.log("Gemini generation aborted by user.");
            // Reset to prevent hanging
            return "INTERRUPTED_BY_USER";
        }
        console.error("Gemini API Error:", err);
        return `API Error: ${err.message}`;
    }
}

async function submitEvidence(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
        alert("File too large. Please select a file under 5MB.");
        return;
    }
    
    const reader = new FileReader();
    reader.onload = async function(event) {
        const base64String = event.target.result.split(',')[1];
        if (!STATE.evidence) STATE.evidence = [];
        
        STATE.evidence.push({
            name: file.name,
            mimeType: file.type,
            data: base64String
        });
        
        STATE.chat.push({
            role: STATE.setup.role,
            name: STATE.setup.role === 'Defense' ? 'Atty. Priya Patel' : 'P.P. Vikram Singh',
            text: `[Submits visual media evidence to the court: ${file.name}] Your Honor, I present this key evidence for the record securely. Please analyze it closely.`,
            isAi: false,
            evidenceRef: STATE.evidence.length - 1
        });
        render();
        
        triggerAiOpponent();
    };
    reader.readAsDataURL(file);
}

async function endTrial() {
    if (!confirm("Are you sure you want to end the trial and review your performance?")) return;
    
    STATE.showFeedbackModal = true;
    STATE.feedbackText = "Analyzing your trial arguments and mapping legal strategy... <br/><br/><div style='text-align:center'><i data-lucide='loader' class='spin' style='width:32px; height:32px; color:var(--gold);'></i></div>";
    render();
    
    const systemPrompt = "You are a senior Indian judge acting as a legal mentor. Review the following transcript of a trial meticulously. The user played the role: " + STATE.setup.role + ". Provide a detailed, brutally honest but constructive evaluation of their legal performance. Format clearly with **Strengths**, **Areas for Improvement**, and your **Final Ruling** on their arguments. Use plain text and markdown. Be critical.";
    
    const response = await generateGeminiResponse(systemPrompt, STATE.chat);
    
    STATE.feedbackText = response;
    render();
}

async function sendArgument(type) {
    const input = document.getElementById('userInput');
    let text = input.value.trim();
    
    if (type === 'objection' && !text) {
        input.value = "Analyzing and generating objection...";
        const autoPrompt = `You are an expert Indian lawyer acting as the ${STATE.setup.role}. Analyze the last statement by the opposing counsel and generate a realistic, specific legal objection to it based on Indian Evidence Act or CPC/CrPC principles. Keep it under 2 sentences. Start exactly with "OBJECTION! Your Honor,". Do not add any action brackets.`;
        text = await generateGeminiResponse(autoPrompt, STATE.chat);
        input.value = "";
        
        if (!text || text.startsWith("API Error")) {
            alert(text || "Failed to generate objection");
            return;
        }
    } else if (!text) {
        return;
    } else if (type === 'objection' && text) {
        text = "OBJECTION! " + text;
    }

    // Add user message
    STATE.chat.push({
        role: STATE.setup.role,
        name: STATE.setup.role === 'Defense' ? 'Atty. Priya Patel' : 'P.P. Vikram Singh',
        text: text,
        isAi: false
    });

    input.value = '';
    STATE.recordingBaseText = '';
    render();

    triggerAiOpponent();
}

async function triggerAiOpponent() {
    const t = document.getElementById('transcript');
    if (t) t.scrollTop = t.scrollHeight;

    const loadingMsgIndex = STATE.chat.length;
    STATE.chat.push({
        role: 'System',
        name: 'Simulating...',
        text: "Thinking...",
        isAi: true
    });
    render();

    const systemPrompt = `You are an AI orchestrating an Indian courtroom simulation. Case: State v. Rohit Sharma (${STATE.setup.caseType}, Difficulty: ${STATE.setup.difficulty}).
Current phase: ${STATE.phases[STATE.currentPhaseIndex]}.
The USER is playing the role of ${STATE.setup.role}.
You control all OTHER roles: Judge (Hon. Anjali Sharma), Prosecution (P.P. Vikram Singh), Defense (Atty. Priya Patel), Witness (Inspector Rajesh Kumar).

Analyze the transcript. Decide which AI-controlled character should speak next.
If it is the USER's turn to speak or present (e.g., they were asked a question, or it's implicitly their turn), respond EXACTLY with:
WAIT

Otherwise, generate the dialogue for ONE AI character. Format your response exactly as:
Role|Dialogue
Example: Judge|Objection sustained. Prosecution, proceed.

Do not include any action brackets. Respond with ONLY ONE character's dialogue.`;

    const aiResponse = await generateGeminiResponse(systemPrompt, STATE.chat.slice(0, -1));

    if (aiResponse === "INTERRUPTED_BY_USER") {
        STATE.chat.splice(loadingMsgIndex, 1);
        render();
        return;
    }

    if (aiResponse.trim() === "WAIT") {
        STATE.chat.splice(loadingMsgIndex, 1);
        render();
        return;
    }

    const parts = aiResponse.split('|');
    if (parts.length >= 2) {
        let role = parts[0].trim();
        let text = parts.slice(1).join('|').trim();
        
        let name = 'Unknown';
        if (role === 'Judge') name = 'Hon. Anjali Sharma';
        else if (role === 'Prosecution') name = 'P.P. Vikram Singh';
        else if (role === 'Defense') name = 'Atty. Priya Patel';
        else if (role === 'Witness') name = 'Inspector Rajesh Kumar';
        else name = role;

        STATE.chat[loadingMsgIndex] = {
            role: role,
            name: name,
            text: text,
            isAi: true
        };
    } else {
        STATE.chat[loadingMsgIndex] = {
            role: 'Judge',
            name: 'Hon. Anjali Sharma',
            text: aiResponse,
            isAi: true
        };
    }
    
    render();

    setTimeout(() => {
        const tr = document.getElementById('transcript');
        if (tr) tr.scrollTop = tr.scrollHeight;
    }, 50);

    let voicePromise = playVoice(loadingMsgIndex);
    if (voicePromise instanceof Promise) {
        await voicePromise;
    } else {
        await new Promise(r => setTimeout(r, 2000));
    }

    // Auto-loop to see if someone else should reply immediately (unless interrupted)
    if (!STATE.abortControllers.gemini && !STATE.abortControllers.murf && !STATE.currentAudio) {
        triggerAiOpponent();
    }
}

async function playVoice(index) {
    const msg = STATE.chat[index];
    if (!msg) return;

    const btn = document.getElementById(`audio-btn-${index}`);
    if (btn) btn.innerHTML = '<i data-lucide="loader" width="12" class="spin"></i> GENERATING...';
    lucide.createIcons();

    try {
        // Voice selection based on role
        let voiceId = 'en-US-natalie';
        if (msg.role === 'Prosecution' || msg.role === 'Judge') voiceId = 'en-US-marcus';
        else voiceId = 'en-US-natalie';

        STATE.abortControllers.murf = new AbortController();

        const response = await fetch('/api/murf', {
            method: 'POST',
            signal: STATE.abortControllers.murf.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text: msg.text,
                voiceId: voiceId,
                style: 'Conversational',
                format: 'MP3',
                sampleRate: 24000
            })
        });

        const data = await response.json();

        // Reset controller
        if (STATE.abortControllers.murf) {
            STATE.abortControllers.murf = null;
        }

        if (data.audioFile) {
            if (STATE.currentAudio) {
                STATE.currentAudio.pause();
                STATE.currentAudio.currentTime = 0;
                if (STATE.currentPlayingBtn) {
                    STATE.currentPlayingBtn.innerHTML = '<i data-lucide="volume-2" width="12"></i> PLAY AUDIO';
                }
            }
            const audio = new Audio(data.audioFile);
            STATE.currentAudio = audio;
            STATE.currentPlayingBtn = btn;
            
            audio.play();
            if (btn) btn.innerHTML = '<i data-lucide="volume-2" width="12"></i> PLAYING...';
            
            return new Promise((resolve) => {
                audio.onended = () => {
                    if (btn) btn.innerHTML = '<i data-lucide="volume-2" width="12"></i> PLAY AUDIO';
                    lucide.createIcons();
                    STATE.currentAudio = null;
                    STATE.currentPlayingBtn = null;
                    resolve();
                };
            });
        } else {
            throw new Error(data.message || "Failed to generate audio");
        }
    } catch (err) {
        if (err.name === 'AbortError') {
            console.log("Murf generation aborted by user.");
            if (btn) btn.innerHTML = '<i data-lucide="volume-2" width="12"></i> PLAY AUDIO';
            lucide.createIcons();
            return;
        }
        console.error(err);
        alert("Murf AI Error: " + err.message);
        if (btn) btn.innerHTML = '<i data-lucide="volume-2" width="12"></i> PLAY AUDIO';
    }
    lucide.createIcons();
}

function renderSgds() {
    return `
        <div class="header-bar justify-between">
            <div class="header-logo" style="cursor:pointer;" onclick="setView('landing')"><i data-lucide="arrow-left"></i> BACK TO VERDICT</div>
            <div class="header-tag" style="margin:0; border-color:var(--gold); color:var(--gold);">SGDS: ACADEMIC STUDY & DOUBT SOLVER</div>
            <div class="flex items-center gap-4 text-gold"></div>
        </div>
        
        <div class="courtroom-layout" style="display:flex; justify-content:center; background: radial-gradient(circle at center 0%, #1a1a1a 0%, var(--bg-base) 100%);">
            <div class="main-arena" style="max-width:900px; width:100%; border-left:1px solid var(--border-light); border-right:1px solid var(--border-light);">
                
                <div class="transcript-area" id="sgds-transcript">
                    <div class="system-msg">
                        <i data-lucide="book-open" style="margin-right:8px; vertical-align:middle;"></i>
                        SGDS SESSION INITIATED. TYPE OR SPEAK YOUR ACADEMIC QUESTIONS.
                    </div>
                    
                    <div class="dialogue-box prosecution">
                        <i data-lucide="bot" style="position:absolute; left:-18px; top:20px; color:var(--gold); background:var(--bg-base)"></i>
                        <div class="d-header">
                            <div class="d-name" style="color:var(--gold)">SGDS (Legal Tutor)</div>
                        </div>
                        <div class="d-text">
                            Hello! I am SGDS. I am here to personally help you clear any doubts you have regarding law studies, Indian Penal Code, evidence acts, or general legal principles. Ask me anything and I will guide you!
                        </div>
                    </div>

                    ${STATE.sgdsChat.map((msg, index) => renderSgdsMessage(msg, index)).join('')}
                </div>

                <div class="input-area" style="align-items:center;">
                    <button class="btn-secondary" id="sgdsLiveTalkBtn" style="padding: 0 1rem; height:50px; border-color: ${STATE.isLiveTalk ? 'var(--gold)' : 'var(--border-light)'}; color: ${STATE.isLiveTalk ? 'var(--gold)' : 'var(--text-secondary)'}; margin-right:0.5rem;" onclick="toggleLiveTalk()" title="Live Talk (Hands-Free Mode)">
                        <i data-lucide="radio" width="16" ${STATE.isLiveTalk ? 'class="spin"' : ''}></i>
                    </button>
                    <button class="btn-secondary" id="sgdsMicBtn" style="padding: 0 1rem; height:50px; border-color:var(--border-light); color: ${STATE.isRecording ? 'var(--accent-red)' : 'var(--text-secondary)'}; margin-right:0.5rem;" onclick="toggleRecording()" title="Record Voice">
                        <i data-lucide="mic" width="16" ${STATE.isRecording ? 'class="spin"' : ''}></i>
                    </button>
                    <textarea class="input-box" id="sgdsUserInput" placeholder="${STATE.isLiveTalk ? 'Listening continuously for Live Talk...' : 'Ask SGDS a question...'}" onkeydown="handleSgdsInput(event)"></textarea>
                    <button class="btn-argue" style="height:50px; margin-left:1rem; border-radius:4px;" onclick="sendSgdsMessage()">ASK <i data-lucide="send" width="16" fill="black"></i></button>
                </div>

            </div>
        </div>
    `;
}

function renderSgdsMessage(msg, index) {
    let iconHTML = '';
    let nameColor = '';
    let alignmentClass = '';

    if (msg.role === 'Student') {
        iconHTML = `<div class="card-icon-sphere sphere-blue" style="position:absolute; right:-18px; top:20px; width:20px; height:20px; border:4px solid var(--bg-base)"></div>`;
        nameColor = 'var(--text-primary)';
        alignmentClass = "border-left:none; border-right:3px solid var(--color-defense);";
    } else {
        iconHTML = `<i data-lucide="bot" style="position:absolute; left:-18px; top:20px; color:var(--gold); background:var(--bg-base)"></i>`;
        nameColor = 'var(--gold)';
        alignmentClass = "border-left:3px solid var(--gold);";
    }

    const audioButton = msg.isAi ? `<div style="margin-top:0.5rem;"><button class="btn-secondary" style="padding:0.25rem 0.5rem; font-size:0.6rem; display:flex; gap:0.25rem; align-items:center;" onclick="playSgdsVoice('${index}')" id="sgds-audio-btn-${index}"><i data-lucide="volume-2" width="12"></i> PLAY AUDIO</button></div>` : '';
    
    let formattedText = msg.text.replace(/\n/g, '<br/>');

    return `
        <div class="dialogue-box" style="${alignmentClass}">
            ${iconHTML}
            <div class="d-header" style="${msg.role === 'Student' ? 'justify-content:flex-end;' : ''}">
                <div class="d-name" style="color:${nameColor}">${msg.name}</div>
            </div>
            <div class="d-text" style="${msg.role === 'Student' ? 'text-align:right;' : ''}">${formattedText}</div>
            ${audioButton}
        </div>
    `;
}

async function sendSgdsMessage() {
    const input = document.getElementById('sgdsUserInput');
    let text = input.value.trim();
    if (!text) return;

    STATE.sgdsChat.push({
        role: 'Student',
        name: 'You',
        text: text,
        isAi: false
    });

    input.value = '';
    STATE.recordingBaseText = '';
    render();

    const t = document.getElementById('sgds-transcript');
    if (t) t.scrollTop = t.scrollHeight;

    const loadingMsgIndex = STATE.sgdsChat.length;
    STATE.sgdsChat.push({
        role: 'SGDS',
        name: 'SGDS',
        text: "Analyzing your question...",
        isAi: true
    });
    render();
    
    if (document.getElementById('sgds-transcript')) document.getElementById('sgds-transcript').scrollTop = document.getElementById('sgds-transcript').scrollHeight;

    const systemPrompt = "You are SGDS (Study Guide & Doubt Solver), an intensely knowledgeable, supportive, and exceptionally clear AI tutor explicitly modeled for Indian law students. Explain concepts, cite correct IPC/CrPC/Evidence Act laws when relevant, and provide easy-to-understand examples. Do not roleplay a trial—you are an external mentoring service. Break information down concisely without heavy code blocks.";

    const aiResponse = await generateGeminiResponse(systemPrompt, STATE.sgdsChat.slice(0, -1));

    if (aiResponse === "INTERRUPTED_BY_USER") {
        STATE.sgdsChat.splice(loadingMsgIndex, 1);
        render();
        return;
    }

    STATE.sgdsChat[loadingMsgIndex].text = aiResponse;
    render();

    setTimeout(() => {
        const tr = document.getElementById('sgds-transcript');
        if (tr) tr.scrollTop = tr.scrollHeight;
    }, 50);

    playSgdsVoice(loadingMsgIndex);
}

function handleSgdsInput(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendSgdsMessage();
    }
}

async function playSgdsVoice(index) {
    const msg = STATE.sgdsChat[index];
    if (!msg) return;

    const btn = document.getElementById(`sgds-audio-btn-${index}`);
    if (btn) btn.innerHTML = '<i data-lucide="loader" width="12" class="spin"></i> GENERATING...';
    lucide.createIcons();

    try {
        const response = await fetch('/api/murf', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                text: msg.text,
                voiceId: "en-US-marcus",
                style: 'Conversational',
                format: 'MP3',
                sampleRate: 24000
            })
        });

        const data = await response.json();

        if (data.audioFile) {
            if (STATE.currentAudio) {
                STATE.currentAudio.pause();
                STATE.currentAudio.currentTime = 0;
                if (STATE.currentPlayingBtn) {
                    STATE.currentPlayingBtn.innerHTML = '<i data-lucide="volume-2" width="12"></i> PLAY AUDIO';
                }
            }
            const audio = new Audio(data.audioFile);
            STATE.currentAudio = audio;
            STATE.currentPlayingBtn = btn;
            
            audio.play();
            if (btn) btn.innerHTML = '<i data-lucide="volume-2" width="12"></i> PLAYING...';
            audio.onended = () => {
                if (btn) btn.innerHTML = '<i data-lucide="volume-2" width="12"></i> PLAY AUDIO';
                lucide.createIcons();
                STATE.currentAudio = null;
                STATE.currentPlayingBtn = null;
            };
        } else {
            throw new Error(data.message || "Failed to generate audio");
        }
    } catch (err) {
        console.error(err);
        alert("Murf AI Error: " + err.message);
        if (btn) btn.innerHTML = '<i data-lucide="volume-2" width="12"></i> PLAY AUDIO';
    }
    lucide.createIcons();
}

// Add CSS for spinner
const style = document.createElement('style');
style.textContent = `
  @keyframes spin { 100% { transform: rotate(360deg); } }
  .spin { animation: spin 1s linear infinite; }
`;
document.head.appendChild(style);

function attachEventListeners() { }

// Initialize empty app
render();
