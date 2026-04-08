// ==========================================
// Configuración Principal
// ==========================================
const URL = "https://teachablemachine.withgoogle.com/models/96L13PPnZ/";

// Variables de estado
let model, webcam, maxPredictions;
let isRunning = false;
let isAlertActive = false;

// Audio Context y nodos para la sirena
let audioContext;
let oscillator;
let lfo;
let gainNode;

// Referencias del DOM
const container = document.getElementById("webcam-container");
const initMessage = document.getElementById("init-message");
const scannerLine = document.getElementById("scanner");
const hudOverlay = document.getElementById("hud");
const alertBanner = document.getElementById("alert-banner");
const labelContainer = document.getElementById("label-container");
const statusBadge = document.getElementById("camera-status");
const startBtn = document.getElementById("start-btn");
const stopBtn = document.getElementById("stop-btn");
const errorBox = document.getElementById("error-message");
const stateIndicator = document.getElementById("state-indicator");
const stateIcon = document.getElementById("state-icon");
const stateText = document.getElementById("state-text");
const thresholdInput = document.getElementById("threshold");
const thresholdVal = document.getElementById("threshold-val");

// ==========================================
// Lógica de Detección e Inicialización
// ==========================================

// Palabras clave para identificar la clase de somnolencia (ignorando mayúsculas)
const drowsinessKeywords = ['somnolencia', 'dormido', 'sleep', 'fatiga', 'cansado', 'cerrado', 'sueño'];

function isDrowsinessClass(className) {
    const lowerClass = className.toLowerCase();
    return drowsinessKeywords.some(keyword => lowerClass.includes(keyword));
}

// Actualiza el texto del slider
thresholdInput.addEventListener('input', function() {
    thresholdVal.innerText = `${this.value}%`;
});

async function init() {
    errorBox.classList.add("hidden");
    startBtn.disabled = true;
    startBtn.innerText = "Cargando IA...";

    const modelURL = URL + "model.json";
    const metadataURL = URL + "metadata.json";

    try {
        // Cargar el modelo y los metadatos
        model = await tmImage.load(modelURL, metadataURL);
        maxPredictions = model.getTotalClasses();

        // Configuración de la cámara web
        const width = 400; // Será responsivo por CSS
        const height = 400;
        const flip = true; // Espejar imagen
        webcam = new tmImage.Webcam(width, height, flip);
        
        // Solicitar acceso a la cámara
        await webcam.setup();
        await webcam.play();
        
        // Finalizar proceso de carga UI
        initMessage.classList.add("hidden");
        scannerLine.classList.remove("hidden");
        hudOverlay.classList.remove("hidden");
        hudOverlay.classList.add("active");
        statusBadge.innerText = "Activo";
        statusBadge.classList.add("active");
        
        // Agregar el canvas al DOM si no existe
        if (!container.querySelector('canvas')) {
            container.appendChild(webcam.canvas);
        }
        
        // Construir la UI de las barras de progreso dinámicamente
        labelContainer.innerHTML = '';
        for (let i = 0; i < maxPredictions; i++) {
            const className = model.getClassLabels()[i];
            
            const div = document.createElement("div");
            div.className = "prediction-item";
            
            const header = document.createElement("div");
            header.className = "prediction-header";
            header.innerHTML = `<span>${className}</span><span id="val-${i}">0%</span>`;
            
            const progressContainer = document.createElement("div");
            progressContainer.className = "progress-container";
            
            const progressBar = document.createElement("div");
            progressBar.className = "progress-bar";
            progressBar.id = `bar-${i}`;
            
            progressContainer.appendChild(progressBar);
            div.appendChild(header);
            div.appendChild(progressContainer);
            labelContainer.appendChild(div);
        }

        // Intercambiar botones
        startBtn.classList.add("hidden");
        stopBtn.classList.remove("hidden");
        startBtn.disabled = false;
        startBtn.innerText = "Activar Sistema";
        
        isRunning = true;
        
        // Inicializar motor de audio luego del primer click del usuario
        initAudioEngine();
        
        // Arrancar el ciclo de actualizaciones
        window.requestAnimationFrame(loop);
        
    } catch (error) {
        console.error("Error iniciando sistema:", error);
        errorBox.classList.remove("hidden");
        startBtn.disabled = false;
        startBtn.innerText = "Reintentar Conexión";
        initMessage.classList.add("hidden");
    }
}

async function loop() {
    if (!isRunning) return;
    webcam.update(); // Actualizar frame de la webcan
    await predict(); // Predecir estado
    window.requestAnimationFrame(loop);
}

async function predict() {
    const predictions = await model.predict(webcam.canvas);
    
    let drowsyProb = 0;
    const thresholdBase = parseInt(thresholdInput.value) / 100;
    let foundDrowsinessClass = false;

    // Actualizar barras y evaluar clases
    for (let i = 0; i < maxPredictions; i++) {
        const prob = predictions[i].probability;
        const className = predictions[i].className;
        const probPercent = Math.round(prob * 100);
        
        // Actualizar UI para cada clase
        document.getElementById(`val-${i}`).innerText = `${probPercent}%`;
        const bar = document.getElementById(`bar-${i}`);
        bar.style.width = `${probPercent}%`;
        
        // Colores de la barra
        if (probPercent > parseInt(thresholdInput.value)) {
            bar.className = 'progress-bar warning';
        } else {
            bar.className = 'progress-bar';
        }

        // Logica para determinar la clase "Somnolencia"
        if (isDrowsinessClass(className)) {
            foundDrowsinessClass = true;
            if(prob > thresholdBase) {
                bar.className = 'progress-bar danger';
                drowsyProb = prob;
            }
        }
    }
    
    // FALLBACK: Si no hay clase que concuerde con los nombres mapeados,
    // asumiremos temporalmente que el índice 1 es peligro (lo usual: [Normal, Peligro])
    if (!foundDrowsinessClass && maxPredictions > 1) {
        if (predictions[1].probability > thresholdBase) {
             drowsyProb = predictions[1].probability;
             document.getElementById(`bar-1`).className = 'progress-bar danger';
        }
    }

    // Gestionar el Estado Global y Alarma
    if (drowsyProb > thresholdBase) {
        if (!isAlertActive) {
            triggerAlarm();
        }
        updateDashboardState("danger");
    } else {
        if (isAlertActive) {
            stopAlarm();
        }
        updateDashboardState("safe");
    }
}

function updateDashboardState(state) {
    if (state === "danger") {
        stateIndicator.className = "state-indicator danger";
        stateIcon.innerText = "🛑";
        stateText.innerText = "¡ALERTA CRÍTICA!";
        scannerLine.classList.add("warning");
        hudOverlay.classList.add("danger");
    } else {
        stateIndicator.className = "state-indicator safe";
        stateIcon.innerText = "🛡️";
        stateText.innerText = "Conductor Atento";
        scannerLine.classList.remove("warning");
        hudOverlay.classList.remove("danger");
    }
}

// ==========================================
// Control de Audio (Web Audio API)
// ==========================================

function initAudioEngine() {
    if (!audioContext) {
        // Soporte cross-browser
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        audioContext = new AudioContext();
    }
    if (audioContext.state === 'suspended') {
        audioContext.resume();
    }
}

function triggerAlarm() {
    isAlertActive = true;
    alertBanner.classList.remove("hidden");
    
    if (!audioContext) return;
    if (audioContext.state === 'suspended') {
        audioContext.resume();
    }
    
    try {
        // Configuramos la "Sirena" con osciladores
        oscillator = audioContext.createOscillator();
        gainNode = audioContext.createGain();
        lfo = audioContext.createOscillator();
        
        oscillator.type = 'sawtooth';
        oscillator.frequency.value = 550; // Frecuencia base
        
        // Modulador de baja frecuencia (LFO) para el efecto sirena
        lfo.type = 'sine';
        lfo.frequency.value = 3.5; // Velocidad de subida y bajada
        
        const lfoGain = audioContext.createGain();
        lfoGain.gain.value = 250; // Rango de la modulación
        
        // Conexiones
        lfo.connect(lfoGain);
        lfoGain.connect(oscillator.frequency);
        
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        // Volumen moderado para no dañar los oídos
        gainNode.gain.setValueAtTime(0.15, audioContext.currentTime);
        
        // Iniciar
        lfo.start();
        oscillator.start();
    } catch(e) {
        console.warn("No se pudo iniciar el audio:", e);
    }
}

function stopAlarm() {
    isAlertActive = false;
    alertBanner.classList.add("hidden");
    
    if (oscillator && lfo) {
        try {
            // Suavizar la parada del sonido
            if (gainNode) {
                gainNode.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.1);
            }
            setTimeout(() => {
                oscillator.stop();
                lfo.stop();
                oscillator.disconnect();
                lfo.disconnect();
            }, 100);
        } catch(e) {}
    }
}

// ==========================================
// Controles de Inicio/Parada Generales
// ==========================================

function startSystem() {
    initMessage.classList.remove("hidden");
    init();
}

function stopSystem() {
    isRunning = false;
    
    if (webcam) {
        webcam.stop();
    }
    
    stopAlarm();
    
    // Resetear UI
    startBtn.classList.remove("hidden");
    stopBtn.classList.add("hidden");
    startBtn.innerText = "Activar Sistema";
    
    statusBadge.innerText = "Inactivo";
    statusBadge.classList.remove("active");
    
    scannerLine.classList.add("hidden");
    hudOverlay.classList.remove("active", "danger");
    
    stateIndicator.className = "state-indicator";
    stateIcon.innerText = "💤";
    stateText.innerText = "Sistema Apagado";
    
    // Limpiar barras de progreso
    for(let i=0; i<maxPredictions; i++) {
        const bar = document.getElementById(`bar-${i}`);
        const val = document.getElementById(`val-${i}`);
        if(bar) bar.style.width = '0%';
        if(val) val.innerText = '0%';
    }
}
