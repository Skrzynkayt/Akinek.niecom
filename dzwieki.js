// DŹWIĘKI STRONY AKINEK
// Wszystkie dźwięki generuje przeglądarka (Web Audio), bez plików mp3.
// Ten skrypt musi być wczytany PO głównym skrypcie strony.
(function(){
    let audio = null;
    let muted = false;
    const VOLUME = 0.25; // głośność od 0 do 1

    try{ muted = localStorage.getItem("akinekMuted") === "1"; }catch(e){}

    // Jeden ton: częstotliwość, czas trwania, opóźnienie, kształt fali, głośność
    function tone(freq, dur, delay = 0, type = "sine", vol = 1, endFreq = freq){
        if(muted) return;
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if(!Ctx) return;
        if(!audio) audio = new Ctx();
        if(audio.state === "suspended") audio.resume();

        const t = audio.currentTime + delay;
        const osc = audio.createOscillator();
        const gain = audio.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);

        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(VOLUME * vol, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

        osc.connect(gain).connect(audio.destination);
        osc.start(t);
        osc.stop(t + dur + 0.02);
    }

    function melody(notes, step, type, dur){
        notes.forEach((n,i)=>tone(n, dur, i * step, type));
    }

    const sounds = {
        click:    ()=>tone(600, 0.05, 0, "triangle", 0.5),
        open:     ()=>tone(150, 0.35, 0, "sawtooth", 0.5, 600),
        tick:     ()=>tone(1100, 0.03, 0, "square", 0.25),
        error:    ()=>melody([220,160], 0.12, "square", 0.12),
        sell:     ()=>melody([988,1319], 0.08, "square", 0.25),
        eat:      ()=>tone(500, 0.08, 0, "square", 0.4, 900),
        gameOver: ()=>melody([392,330,262,196], 0.16, "sawtooth", 0.2),

        // Im rzadszy przedmiot, tym bogatszy dźwięk
        gray:     ()=>melody([330,392], 0.1, "triangle", 0.2),
        blue:     ()=>melody([440,554,659], 0.1, "triangle", 0.25),
        purple:   ()=>melody([523,659,784,1047], 0.1, "sine", 0.35),
        gold:     ()=>{
            melody([523,659,784,1047,1319,1568], 0.09, "triangle", 0.4);
            [1047,1319,1568].forEach(f=>tone(f, 1.2, 0.6, "sine", 0.6));
        }
    };

    // Tykanie ruletki: dźwięk za każdym razem, gdy przedmiot mija żółtą linię
    function rouletteTicks(){
        const wrap = document.getElementById("rouletteWrap");
        const track = document.getElementById("rouletteTrack");
        const start = performance.now();
        let last = null;

        function frame(now){
            const transform = getComputedStyle(track).transform;
            const x = transform === "none" ? 0 : new DOMMatrix(transform).m41;
            const index = Math.floor((wrap.clientWidth / 2 - x) / 142);

            if(last !== null && index !== last) sounds.tick();
            last = index;

            if(now - start < 5100) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
    }

    // PODPIĘCIE DŹWIĘKÓW POD ISTNIEJĄCE FUNKCJE STRONY

    const originalOpenCase = openCase;
    openCase = function(){
        const wasOpening = openingInProgress;
        originalOpenCase();

        if(!wasOpening && openingInProgress){
            sounds.open();
            rouletteTicks();
            // Chwilę po tym, jak przedmiot trafi do ekwipunku
            setTimeout(()=>{
                const item = inventory[inventory.length - 1];
                if(item && sounds[item.rarity]) sounds[item.rarity]();
            }, 5320);
        }else if(!wasOpening && selectedCase &&
                 stats.money < caseData[selectedCase].price){
            sounds.error();
        }
    };

    const originalSellItem = sellItem;
    sellItem = function(id){
        const before = inventory.length;
        originalSellItem(id);
        if(inventory.length < before) sounds.sell();
    };

    const originalMoveSnake = moveSnake;
    moveSnake = function(){
        const before = score;
        originalMoveSnake();
        if(score > before) sounds.eat();
    };

    const originalDisplayGameOver = displayGameOver;
    displayGameOver = function(){
        originalDisplayGameOver();
        sounds.gameOver();
    };

    // Klik przy zakładkach i wyborze skrzynki
    document.addEventListener("click", e=>{
        if(e.target.closest("nav button, .case-card button")) sounds.click();
    });

    // PRZYCISK WYCISZENIA (prawy dolny róg)
    const muteButton = document.createElement("button");
    muteButton.type = "button";
    muteButton.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:10";

    function updateLabel(){
        muteButton.textContent = muted ? "🔇" : "🔊";
        muteButton.setAttribute("aria-label", muted ? "Włącz dźwięk" : "Wycisz dźwięk");
    }

    muteButton.addEventListener("click", ()=>{
        muted = !muted;
        try{ localStorage.setItem("akinekMuted", muted ? "1" : "0"); }catch(e){}
        updateLabel();
        sounds.click();
    });

    updateLabel();
    document.body.appendChild(muteButton);
})();

// MUZYKA JAZZOWA W TLE (też generowana przez przeglądarkę)
(function(){
    const VOLUME = 0.12;          // głośność muzyki od 0 do 1
    const BEAT = 60 / 112;        // tempo: 112 uderzeń na minutę

    // Takty: linia basu (4 nuty) i akord, jako numery nut MIDI
    const BARS = [
        {bass:[38,41,45,44], chord:[53,57,60,64]},  // Dm7
        {bass:[43,47,50,49], chord:[53,57,59,64]},  // G7
        {bass:[36,40,43,45], chord:[52,55,59,62]},  // Cmaj7
        {bass:[45,43,40,39], chord:[55,58,61,64]}   // A7
    ];

    let enabled = true;
    try{ enabled = localStorage.getItem("akinekMusic") !== "0"; }catch(e){}

    let ctx, master, noise, timer = null, nextTime = 0, bar = 0;

    const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);

    function note(midi, t, dur, type, vol){
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.value = hz(midi);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(vol, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain).connect(master);
        osc.start(t);
        osc.stop(t + dur + 0.02);
    }

    // Talerz perkusyjny z szumu
    function cymbal(t, vol){
        const src = ctx.createBufferSource();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        src.buffer = noise;
        filter.type = "highpass";
        filter.frequency.value = 6000;
        gain.gain.setValueAtTime(vol, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        src.connect(filter).connect(gain).connect(master);
        src.start(t);
        src.stop(t + 0.2);
    }

    function playBar(t){
        const {bass, chord} = BARS[bar % BARS.length];
        const swing = BEAT * 2 / 3;

        bass.forEach((n,i)=>{
            note(n, t + i * BEAT, BEAT * 0.9, "triangle", 0.9);
            cymbal(t + i * BEAT, 0.15);
            if(i % 2) cymbal(t + i * BEAT + swing, 0.1);
        });

        // Akordy "pianina" na 1 i między 2 a 3
        [0, BEAT + swing].forEach(offset=>
            chord.forEach(n=>note(n, t + offset, BEAT * 0.9, "sine", 0.22))
        );

        // Losowa improwizacja na nutach akordu
        for(let i = 0; i < 4; i++){
            if(Math.random() < 0.45){
                const n = chord[Math.floor(Math.random() * chord.length)] + 12;
                note(n, t + i * BEAT + (Math.random() < 0.5 ? swing : 0),
                     BEAT * 0.7, "triangle", 0.25);
            }
        }
        bar++;
    }

    function schedule(){
        if(nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.05;
        while(nextTime < ctx.currentTime + 1.5){
            playBar(nextTime);
            nextTime += BEAT * 4;
        }
    }

    function start(){
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if(!Ctx) return;
        if(!ctx){
            ctx = new Ctx();
            master = ctx.createGain();
            master.gain.value = VOLUME;
            master.connect(ctx.destination);
            noise = ctx.createBuffer(1, ctx.sampleRate / 5, ctx.sampleRate);
            const data = noise.getChannelData(0);
            for(let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        }
        ctx.resume();
        if(!timer){
            schedule();
            timer = setInterval(schedule, 250);
        }
    }

    function stop(){
        clearInterval(timer);
        timer = null;
        if(ctx) ctx.suspend();
    }

    // PRZYCISK MUZYKI (nad przyciskiem wyciszania)
    const button = document.createElement("button");
    button.type = "button";
    button.style.cssText = "position:fixed;right:16px;bottom:72px;z-index:10";

    function updateLabel(){
        button.textContent = enabled ? "🎷" : "🎷✖";
        button.setAttribute("aria-label", enabled ? "Wyłącz muzykę" : "Włącz muzykę");
    }

    button.addEventListener("click", ()=>{
        // Jeśli muzyka jeszcze nie ruszyła, pierwszy klik ją uruchamia
        enabled = enabled && !timer ? true : !enabled;
        try{ localStorage.setItem("akinekMusic", enabled ? "1" : "0"); }catch(e){}
        enabled ? start() : stop();
        updateLabel();
    });

    // Przeglądarki blokują autoodtwarzanie, więc start po pierwszej interakcji
    function firstGesture(e){
        if(e.target === button) return;
        document.removeEventListener("click", firstGesture, true);
        document.removeEventListener("keydown", firstGesture, true);
        if(enabled) start();
    }
    document.addEventListener("click", firstGesture, true);
    document.addEventListener("keydown", firstGesture, true);

    updateLabel();
    document.body.appendChild(button);
})();
