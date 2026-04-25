/**
 * 攀岩挑战游戏 - 核心游戏逻辑
 * 使用WebGL进行3D渲染
 */

class RockClimbingGame {
    constructor() {
        this.canvas = document.getElementById('game-canvas');
        this.gl = this.canvas.getContext('webgl') || this.canvas.getContext('experimental-webgl');
        
        if (!this.gl) {
            alert('您的浏览器不支持WebGL');
            return;
        }
        
        this.initGame();
        this.initWebGL();
        this.initEventListeners();
        this.loadGameData();
        this.renderMenu();
    }
    
    initGame() {
        this.gameState = 'menu';
        this.currentLevel = 1;
        this.maxUnlockedLevel = 1;
        
        this.player = {
            x: 0,
            y: 0,
            z: 0,
            targetY: 0,
            velocityY: 0,
            isClimbing: false,
            currentHold: null,
            nextHold: null,
            climbProgress: 0,
            skin: 0,
            leftHand: { x: 0, y: 0, active: false },
            rightHand: { x: 0, y: 0, active: false },
            leftFoot: { x: 0, y: 0 },
            rightFoot: { x: 0, y: 0 }
        };
        
        this.camera = {
            x: 0,
            y: 0,
            z: 5,
            targetY: 0
        };
        
        this.levelConfig = this.generateLevelConfig();
        
        this.holds = [];
        this.obstacles = [];
        this.powerUps = [];
        this.particles = [];
        
        this.holdTimeLimit = 10;
        this.currentHoldTime = 10;
        this.gameStartTime = 0;
        this.elapsedTime = 0;
        this.reachedHeight = 0;
        
        this.skins = [
            { id: 0, name: '新手攀岩者', emoji: '🧗', color: [0.3, 0.7, 0.9], unlocked: true, condition: '初始解锁' },
            { id: 1, name: '速攀高手', emoji: '🏃', color: [0.9, 0.4, 0.4], unlocked: false, condition: '通关第3关解锁' },
            { id: 2, name: '装备达人', emoji: '🎒', color: [0.4, 0.9, 0.4], unlocked: false, condition: '通关第6关解锁' },
            { id: 3, name: '雪山勇士', emoji: '❄️', color: [0.9, 0.9, 0.9], unlocked: false, condition: '通关第9关解锁' },
            { id: 4, name: '岩壁大师', emoji: '👑', color: [1.0, 0.84, 0.0], unlocked: false, condition: '通关第12关解锁' },
            { id: 5, name: '暗夜忍者', emoji: '🥷', color: [0.2, 0.2, 0.3], unlocked: false, condition: '任意关卡获得金牌解锁' }
        ];
        
        this.levelStats = {};
        for (let i = 1; i <= 12; i++) {
            this.levelStats[i] = {
                completed: false,
                bestTime: null,
                bestHeight: 0,
                medal: null
            };
        }
        
        this.totalMedals = { gold: 0, silver: 0, bronze: 0 };
        
        this.animationFrame = null;
        this.lastTime = 0;
        
        this.resizeCanvas();
    }
    
    generateLevelConfig() {
        const configs = [];
        for (let i = 1; i <= 12; i++) {
            configs[i] = {
                level: i,
                targetHeight: 50 + i * 20,
                holdDensity: Math.max(0.6, 1 - i * 0.03),
                obstacleDensity: 0.1 + i * 0.03,
                powerUpDensity: 0.05,
                minHoldSpacing: 1.5 + i * 0.1,
                wallAngle: 0 + i * 2,
                holdTimeBase: Math.max(5, 12 - i * 0.5),
                medalTimes: {
                    gold: 30 + i * 5,
                    silver: 45 + i * 8,
                    bronze: 60 + i * 10
                }
            };
        }
        return configs;
    }
    
    initWebGL() {
        const gl = this.gl;
        
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.clearColor(0.1, 0.15, 0.2, 1.0);
        
        this.createShaders();
        this.createGeometries();
    }
    
    createShaders() {
        const gl = this.gl;
        
        const vertexShaderSource = `
            attribute vec3 aPosition;
            attribute vec3 aNormal;
            attribute vec2 aTexCoord;
            
            uniform mat4 uProjection;
            uniform mat4 uView;
            uniform mat4 uModel;
            
            varying vec3 vNormal;
            varying vec3 vPosition;
            varying vec2 vTexCoord;
            
            void main() {
                vec4 worldPos = uModel * vec4(aPosition, 1.0);
                vPosition = worldPos.xyz;
                vNormal = mat3(uModel) * aNormal;
                vTexCoord = aTexCoord;
                gl_Position = uProjection * uView * worldPos;
            }
        `;
        
        const fragmentShaderSource = `
            precision mediump float;
            
            varying vec3 vNormal;
            varying vec3 vPosition;
            varying vec2 vTexCoord;
            
            uniform vec3 uColor;
            uniform vec3 uLightPos;
            uniform vec3 uViewPos;
            uniform float uShininess;
            
            void main() {
                vec3 normal = normalize(vNormal);
                vec3 lightDir = normalize(uLightPos - vPosition);
                vec3 viewDir = normalize(uViewPos - vPosition);
                vec3 reflectDir = reflect(-lightDir, normal);
                
                float ambient = 0.3;
                float diffuse = max(dot(normal, lightDir), 0.0) * 0.6;
                float specular = pow(max(dot(viewDir, reflectDir), 0.0), uShininess) * 0.3;
                
                vec3 result = uColor * (ambient + diffuse + specular);
                gl_FragColor = vec4(result, 1.0);
            }
        `;
        
        const vertexShader = this.compileShader(gl.VERTEX_SHADER, vertexShaderSource);
        const fragmentShader = this.compileShader(gl.FRAGMENT_SHADER, fragmentShaderSource);
        
        this.mainProgram = gl.createProgram();
        gl.attachShader(this.mainProgram, vertexShader);
        gl.attachShader(this.mainProgram, fragmentShader);
        gl.linkProgram(this.mainProgram);
        
        if (!gl.getProgramParameter(this.mainProgram, gl.LINK_STATUS)) {
            console.error('着色器程序链接失败:', gl.getProgramInfoLog(this.mainProgram));
        }
        
        this.attribs = {
            position: gl.getAttribLocation(this.mainProgram, 'aPosition'),
            normal: gl.getAttribLocation(this.mainProgram, 'aNormal'),
            texCoord: gl.getAttribLocation(this.mainProgram, 'aTexCoord')
        };
        
        this.uniforms = {
            projection: gl.getUniformLocation(this.mainProgram, 'uProjection'),
            view: gl.getUniformLocation(this.mainProgram, 'uView'),
            model: gl.getUniformLocation(this.mainProgram, 'uModel'),
            color: gl.getUniformLocation(this.mainProgram, 'uColor'),
            lightPos: gl.getUniformLocation(this.mainProgram, 'uLightPos'),
            viewPos: gl.getUniformLocation(this.mainProgram, 'uViewPos'),
            shininess: gl.getUniformLocation(this.mainProgram, 'uShininess')
        };
    }
    
    compileShader(type, source) {
        const gl = this.gl;
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error('着色器编译失败:', gl.getShaderInfoLog(shader));
            gl.deleteShader(shader);
            return null;
        }
        
        return shader;
    }
    
    createGeometries() {
        this.geometries = {
            cube: this.createCubeGeometry(),
            cylinder: this.createCylinderGeometry(),
            sphere: this.createSphereGeometry(),
            plane: this.createPlaneGeometry()
        };
    }
    
    createCubeGeometry() {
        const gl = this.gl;
        
        const positions = [];
        const normals = [];
        const texCoords = [];
        const indices = [];
        
        const faces = [
            { normal: [0, 0, 1], vertices: [[-1,-1,1], [1,-1,1], [1,1,1], [-1,1,1]] },
            { normal: [0, 0, -1], vertices: [[1,-1,-1], [-1,-1,-1], [-1,1,-1], [1,1,-1]] },
            { normal: [0, 1, 0], vertices: [[-1,1,1], [1,1,1], [1,1,-1], [-1,1,-1]] },
            { normal: [0, -1, 0], vertices: [[-1,-1,-1], [1,-1,-1], [1,-1,1], [-1,-1,1]] },
            { normal: [1, 0, 0], vertices: [[1,-1,1], [1,-1,-1], [1,1,-1], [1,1,1]] },
            { normal: [-1, 0, 0], vertices: [[-1,-1,-1], [-1,-1,1], [-1,1,1], [-1,1,-1]] }
        ];
        
        let vertexIndex = 0;
        const uv = [[0,0], [1,0], [1,1], [0,1]];
        
        for (const face of faces) {
            for (let i = 0; i < 4; i++) {
                positions.push(...face.vertices[i].map(v => v * 0.5));
                normals.push(...face.normal);
                texCoords.push(...uv[i]);
            }
            indices.push(vertexIndex, vertexIndex + 1, vertexIndex + 2);
            indices.push(vertexIndex, vertexIndex + 2, vertexIndex + 3);
            vertexIndex += 4;
        }
        
        return this.createBufferGeometry(positions, normals, texCoords, indices);
    }
    
    createCylinderGeometry(radiusTop = 0.5, radiusBottom = 0.5, height = 1, segments = 16) {
        const gl = this.gl;
        
        const positions = [];
        const normals = [];
        const texCoords = [];
        const indices = [];
        
        for (let i = 0; i <= segments; i++) {
            const theta = (i / segments) * Math.PI * 2;
            const cosT = Math.cos(theta);
            const sinT = Math.sin(theta);
            
            positions.push(radiusBottom * cosT, -height / 2, radiusBottom * sinT);
            normals.push(cosT, 0, sinT);
            texCoords.push(i / segments, 0);
            
            positions.push(radiusTop * cosT, height / 2, radiusTop * sinT);
            normals.push(cosT, 0, sinT);
            texCoords.push(i / segments, 1);
        }
        
        for (let i = 0; i < segments; i++) {
            const a = i * 2;
            const b = i * 2 + 1;
            const c = i * 2 + 2;
            const d = i * 2 + 3;
            indices.push(a, b, c);
            indices.push(b, d, c);
        }
        
        const topCenter = positions.length / 3;
        positions.push(0, height / 2, 0);
        normals.push(0, 1, 0);
        texCoords.push(0.5, 0.5);
        
        const bottomCenter = positions.length / 3;
        positions.push(0, -height / 2, 0);
        normals.push(0, -1, 0);
        texCoords.push(0.5, 0.5);
        
        for (let i = 0; i <= segments; i++) {
            const theta = (i / segments) * Math.PI * 2;
            const cosT = Math.cos(theta);
            const sinT = Math.sin(theta);
            
            positions.push(radiusTop * cosT, height / 2, radiusTop * sinT);
            normals.push(0, 1, 0);
            texCoords.push(0.5 + cosT * 0.5, 0.5 + sinT * 0.5);
            
            positions.push(radiusBottom * cosT, -height / 2, radiusBottom * sinT);
            normals.push(0, -1, 0);
            texCoords.push(0.5 + cosT * 0.5, 0.5 + sinT * 0.5);
        }
        
        for (let i = 0; i < segments; i++) {
            indices.push(topCenter, (segments + 1) * 2 + 2 + i * 2, (segments + 1) * 2 + 2 + (i + 1) * 2);
            indices.push(bottomCenter, (segments + 1) * 2 + 3 + (i + 1) * 2, (segments + 1) * 2 + 3 + i * 2);
        }
        
        return this.createBufferGeometry(positions, normals, texCoords, indices);
    }
    
    createSphereGeometry(radius = 0.5, segments = 16, rings = 16) {
        const gl = this.gl;
        
        const positions = [];
        const normals = [];
        const texCoords = [];
        const indices = [];
        
        for (let y = 0; y <= rings; y++) {
            const phi = (y / rings) * Math.PI;
            const sinPhi = Math.sin(phi);
            const cosPhi = Math.cos(phi);
            
            for (let x = 0; x <= segments; x++) {
                const theta = (x / segments) * Math.PI * 2;
                const sinTheta = Math.sin(theta);
                const cosTheta = Math.cos(theta);
                
                const vx = cosTheta * sinPhi;
                const vy = cosPhi;
                const vz = sinTheta * sinPhi;
                
                positions.push(vx * radius, vy * radius, vz * radius);
                normals.push(vx, vy, vz);
                texCoords.push(x / segments, y / rings);
            }
        }
        
        for (let y = 0; y < rings; y++) {
            for (let x = 0; x < segments; x++) {
                const a = y * (segments + 1) + x;
                const b = a + segments + 1;
                indices.push(a, b, a + 1);
                indices.push(b, b + 1, a + 1);
            }
        }
        
        return this.createBufferGeometry(positions, normals, texCoords, indices);
    }
    
    createPlaneGeometry(width = 1, height = 1, widthSegments = 1, heightSegments = 1) {
        const gl = this.gl;
        
        const positions = [];
        const normals = [];
        const texCoords = [];
        const indices = [];
        
        const halfWidth = width / 2;
        const halfHeight = height / 2;
        
        for (let y = 0; y <= heightSegments; y++) {
            for (let x = 0; x <= widthSegments; x++) {
                const u = x / widthSegments;
                const v = y / heightSegments;
                
                positions.push(u * width - halfWidth, v * height - halfHeight, 0);
                normals.push(0, 0, 1);
                texCoords.push(u, v);
            }
        }
        
        for (let y = 0; y < heightSegments; y++) {
            for (let x = 0; x < widthSegments; x++) {
                const a = y * (widthSegments + 1) + x;
                const b = a + widthSegments + 1;
                indices.push(a, b, a + 1);
                indices.push(b, b + 1, a + 1);
            }
        }
        
        return this.createBufferGeometry(positions, normals, texCoords, indices);
    }
    
    createBufferGeometry(positions, normals, texCoords, indices) {
        const gl = this.gl;
        
        const positionBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
        
        const normalBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(normals), gl.STATIC_DRAW);
        
        const texCoordBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, texCoordBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(texCoords), gl.STATIC_DRAW);
        
        const indexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
        
        return {
            position: positionBuffer,
            normal: normalBuffer,
            texCoord: texCoordBuffer,
            index: indexBuffer,
            indexCount: indices.length
        };
    }
    
    initEventListeners() {
        window.addEventListener('resize', () => this.resizeCanvas());
        
        this.canvas.addEventListener('mousedown', (e) => this.handleInput(e));
        this.canvas.addEventListener('touchstart', (e) => {
            e.preventDefault();
            this.handleInput(e.touches[0]);
        });
        
        this.initUIEventListeners();
    }
    
    initUIEventListeners() {
        document.getElementById('start-btn').addEventListener('click', () => this.startGame());
        document.getElementById('level-select-btn').addEventListener('click', () => this.showLevelSelect());
        document.getElementById('skins-btn').addEventListener('click', () => this.showSkinsMenu());
        document.getElementById('stats-btn').addEventListener('click', () => this.showStatsMenu());
        
        document.getElementById('back-from-levels').addEventListener('click', () => this.showMainMenu());
        document.getElementById('back-from-skins').addEventListener('click', () => this.showMainMenu());
        document.getElementById('back-from-stats').addEventListener('click', () => this.showMainMenu());
        
        document.getElementById('pause-btn').addEventListener('click', () => this.togglePause());
        document.getElementById('resume-btn').addEventListener('click', () => this.togglePause());
        document.getElementById('restart-btn').addEventListener('click', () => this.restartLevel());
        document.getElementById('quit-btn').addEventListener('click', () => this.quitToMenu());
        
        document.getElementById('retry-btn').addEventListener('click', () => this.restartLevel());
        document.getElementById('game-over-menu-btn').addEventListener('click', () => this.showMainMenu());
        
        document.getElementById('next-level-btn').addEventListener('click', () => this.nextLevel());
        document.getElementById('complete-menu-btn').addEventListener('click', () => this.showMainMenu());
    }
    
    handleInput(e) {
        if (this.gameState !== 'playing') return;
        
        const rect = this.canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        
        const side = x < 0.5 ? 'left' : 'right';
        this.performClimb(side);
    }
    
    performClimb(side) {
        if (this.player.isClimbing) return;
        
        const currentHold = this.player.currentHold;
        if (!currentHold) return;
        
        let nextHold = null;
        let bestY = currentHold.y;
        
        for (const hold of this.holds) {
            if (hold.y <= currentHold.y) continue;
            
            const sideMatch = (side === 'left' && hold.side <= 0) || (side === 'right' && hold.side >= 0);
            if (!sideMatch) continue;
            
            if (hold.y > bestY && hold.y <= currentHold.y + 5) {
                let hasObstacle = false;
                for (const obs of this.obstacles) {
                    if (Math.abs(obs.y - currentHold.y) < 3 && Math.abs(obs.x - hold.x) < 1) {
                        hasObstacle = true;
                        break;
                    }
                }
                
                if (!hasObstacle) {
                    bestY = hold.y;
                    nextHold = hold;
                }
            }
        }
        
        if (nextHold) {
            this.player.isClimbing = true;
            this.player.nextHold = nextHold;
            this.player.climbProgress = 0;
            this.player.climbDirection = side;
            
            this.addClimbParticles(currentHold.x, currentHold.y);
        }
    }
    
    addClimbParticles(x, y) {
        for (let i = 0; i < 10; i++) {
            this.particles.push({
                x: x + (Math.random() - 0.5) * 0.5,
                y: y,
                z: (Math.random() - 0.5) * 0.5,
                vx: (Math.random() - 0.5) * 0.02,
                vy: Math.random() * 0.01,
                vz: (Math.random() - 0.5) * 0.02,
                life: 1,
                size: 0.02 + Math.random() * 0.03,
                color: [0.6, 0.5, 0.4]
            });
        }
    }
    
    startGame(level = null) {
        if (level) {
            this.currentLevel = level;
        } else {
            this.currentLevel = 1;
        }
        
        this.gameState = 'playing';
        this.initLevel();
        this.gameStartTime = performance.now();
        this.elapsedTime = 0;
        
        this.hideAllMenus();
        document.getElementById('hud').classList.remove('hidden');
        document.getElementById('pause-btn').classList.remove('hidden');
        document.getElementById('control-hint').classList.remove('hidden');
        
        setTimeout(() => {
            document.getElementById('control-hint').classList.add('hidden');
        }, 5000);
        
        this.startGameLoop();
    }
    
    initLevel() {
        const config = this.levelConfig[this.currentLevel];
        
        this.holds = [];
        this.obstacles = [];
        this.powerUps = [];
        this.particles = [];
        
        this.player.y = 0;
        this.player.targetY = 0;
        this.player.velocityY = 0;
        this.player.isClimbing = false;
        this.player.climbProgress = 0;
        this.player.currentHold = null;
        this.player.nextHold = null;
        
        this.camera.y = 0;
        this.camera.targetY = 0;
        
        this.reachedHeight = 0;
        this.currentHoldTime = config.holdTimeBase;
        this.holdTimeLimit = config.holdTimeBase;
        
        this.generateLevel(config);
        
        this.player.currentHold = this.holds[0];
        this.player.x = this.holds[0].x;
        this.player.y = this.holds[0].y;
        
        this.updateHUD();
    }
    
    generateLevel(config) {
        const targetHeight = config.targetHeight;
        const minSpacing = config.minHoldSpacing;
        
        let currentY = -2;
        let lastX = 0;
        
        this.holds.push({
            x: 0,
            y: currentY,
            z: 0,
            side: 0,
            size: 0.3,
            isStart: true
        });
        
        while (currentY < targetHeight) {
            const spacing = minSpacing + Math.random() * 1.5;
            currentY += spacing;
            
            const sideBias = Math.random() < 0.5 ? -1 : 1;
            const xVariation = 1 + Math.random() * 1.5;
            let x = sideBias * xVariation;
            
            x = Math.max(-2.5, Math.min(2.5, x));
            const side = x < 0 ? -1 : 1;
            
            if (Math.abs(x - lastX) < 0.5) {
                x = -x;
            }
            lastX = x;
            
            this.holds.push({
                x: x,
                y: currentY,
                z: 0,
                side: side,
                size: 0.2 + Math.random() * 0.15,
                color: this.getHoldColor()
            });
            
            if (currentY > 0 && Math.random() < config.obstacleDensity) {
                const obsY = currentY - spacing / 2;
                const obsX = (Math.random() - 0.5) * 4;
                this.obstacles.push({
                    x: obsX,
                    y: obsY,
                    z: 0,
                    type: Math.random() < 0.5 ? 'thorn' : 'rock',
                    size: 0.3 + Math.random() * 0.3
                });
            }
            
            if (Math.random() < config.powerUpDensity) {
                this.powerUps.push({
                    x: x + (Math.random() - 0.5) * 0.5,
                    y: currentY + 1,
                    z: 0,
                    type: 'time',
                    value: 3,
                    collected: false,
                    rotation: 0
                });
            }
        }
        
        this.holds.push({
            x: 0,
            y: currentY + 2,
            z: 0,
            side: 0,
            size: 0.5,
            isEnd: true,
            color: [0.3, 0.9, 0.5]
        });
    }
    
    getHoldColor() {
        const colors = [
            [0.9, 0.5, 0.3],
            [0.3, 0.7, 0.9],
            [0.9, 0.9, 0.5],
            [0.7, 0.4, 0.8],
            [0.5, 0.8, 0.5]
        ];
        return colors[Math.floor(Math.random() * colors.length)];
    }
    
    startGameLoop() {
        if (this.animationFrame) {
            cancelAnimationFrame(this.animationFrame);
        }
        this.lastTime = performance.now();
        this.gameLoop();
    }
    
    gameLoop() {
        const currentTime = performance.now();
        const deltaTime = (currentTime - this.lastTime) / 1000;
        this.lastTime = currentTime;
        
        if (this.gameState === 'playing') {
            this.update(deltaTime);
        }
        
        this.render();
        
        this.animationFrame = requestAnimationFrame(() => this.gameLoop());
    }
    
    update(deltaTime) {
        this.elapsedTime += deltaTime;
        this.currentHoldTime -= deltaTime;
        
        if (this.currentHoldTime <= 0) {
            this.gameOver('time');
            return;
        }
        
        if (this.player.isClimbing) {
            this.player.climbProgress += deltaTime * 3;
            
            if (this.player.climbProgress >= 1) {
                this.player.climbProgress = 1;
                
                this.player.currentHold = this.player.nextHold;
                this.player.x = this.player.nextHold.x;
                this.player.y = this.player.nextHold.y;
                
                this.currentHoldTime = this.holdTimeLimit;
                
                this.reachedHeight = Math.max(this.reachedHeight, this.player.y);
                
                if (this.player.currentHold.isEnd) {
                    this.levelComplete();
                    return;
                }
                
                this.checkPowerUpCollection();
                
                if (this.checkObstacleCollision()) {
                    this.gameOver('obstacle');
                    return;
                }
                
                this.player.isClimbing = false;
                this.player.climbProgress = 0;
            } else {
                const startHold = this.player.currentHold;
                const endHold = this.player.nextHold;
                const t = this.player.climbProgress;
                
                const arcHeight = 1.5;
                const midY = Math.max(startHold.y, endHold.y) + arcHeight;
                
                this.player.x = this.lerp(startHold.x, endHold.x, t);
                this.player.y = this.quadraticBezier(startHold.y, midY, endHold.y, t);
            }
        }
        
        this.updateParticles(deltaTime);
        
        this.camera.targetY = this.player.y - 2;
        this.camera.y += (this.camera.targetY - this.camera.y) * deltaTime * 5;
        
        for (const powerUp of this.powerUps) {
            if (!powerUp.collected) {
                powerUp.rotation += deltaTime * 2;
            }
        }
        
        this.updateHUD();
    }
    
    lerp(a, b, t) {
        return a + (b - a) * t;
    }
    
    quadraticBezier(p0, p1, p2, t) {
        const u = 1 - t;
        return u * u * p0 + 2 * u * t * p1 + t * t * p2;
    }
    
    updateParticles(deltaTime) {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.z += p.vz;
            p.vy -= 0.001;
            p.life -= deltaTime * 2;
            
            if (p.life <= 0) {
                this.particles.splice(i, 1);
            }
        }
    }
    
    checkPowerUpCollection() {
        const playerX = this.player.x;
        const playerY = this.player.y;
        
        for (const powerUp of this.powerUps) {
            if (powerUp.collected) continue;
            
            const dx = powerUp.x - playerX;
            const dy = powerUp.y - playerY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < 1) {
                powerUp.collected = true;
                this.collectPowerUp(powerUp);
            }
        }
    }
    
    collectPowerUp(powerUp) {
        if (powerUp.type === 'time') {
            this.currentHoldTime = Math.min(this.currentHoldTime + powerUp.value, this.holdTimeLimit * 1.5);
        }
        
        for (let i = 0; i < 15; i++) {
            this.particles.push({
                x: powerUp.x,
                y: powerUp.y,
                z: (Math.random() - 0.5) * 0.5,
                vx: (Math.random() - 0.5) * 0.05,
                vy: Math.random() * 0.03,
                vz: (Math.random() - 0.5) * 0.05,
                life: 1,
                size: 0.03 + Math.random() * 0.04,
                color: [1.0, 0.8, 0.2]
            });
        }
    }
    
    checkObstacleCollision() {
        const playerX = this.player.x;
        const playerY = this.player.y;
        
        for (const obs of this.obstacles) {
            const dx = obs.x - playerX;
            const dy = obs.y - playerY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < obs.size + 0.3) {
                return true;
            }
        }
        
        return false;
    }
    
    updateHUD() {
        document.getElementById('level-display').textContent = this.currentLevel;
        document.getElementById('height-display').textContent = Math.max(0, Math.floor(this.reachedHeight)) + 'm';
        document.getElementById('time-display').textContent = Math.ceil(this.currentHoldTime) + 's';
        
        const timeDisplay = document.getElementById('time-display');
        if (this.currentHoldTime <= 3) {
            timeDisplay.classList.add('low-time');
        } else {
            timeDisplay.classList.remove('low-time');
        }
        
        const minutes = Math.floor(this.elapsedTime / 60);
        const seconds = Math.floor(this.elapsedTime % 60);
        document.getElementById('timer-display').textContent = 
            minutes.toString().padStart(2, '0') + ':' + seconds.toString().padStart(2, '0');
    }
    
    render() {
        const gl = this.gl;
        
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        
        if (this.gameState === 'menu') {
            this.renderMenuBackground();
            return;
        }
        
        gl.useProgram(this.mainProgram);
        
        const aspect = this.canvas.width / this.canvas.height;
        const projection = this.createPerspectiveMatrix(60, aspect, 0.1, 100);
        
        const view = this.createLookAtMatrix(
            [this.camera.x, this.camera.y + 2, this.camera.z + 6],
            [this.camera.x, this.camera.y + 2, this.camera.z],
            [0, 1, 0]
        );
        
        gl.uniformMatrix4fv(this.uniforms.projection, false, projection);
        gl.uniformMatrix4fv(this.uniforms.view, false, view);
        gl.uniform3f(this.uniforms.lightPos, 5, 10, 5);
        gl.uniform3f(this.uniforms.viewPos, this.camera.x, this.camera.y + 2, this.camera.z + 6);
        
        this.renderWall();
        this.renderHolds();
        this.renderObstacles();
        this.renderPowerUps();
        this.renderPlayer();
        this.renderParticles();
    }
    
    renderMenuBackground() {
        const gl = this.gl;
        
        const time = performance.now() / 1000;
        gl.clearColor(
            0.1 + Math.sin(time * 0.3) * 0.02,
            0.15 + Math.sin(time * 0.2) * 0.02,
            0.2 + Math.sin(time * 0.1) * 0.02,
            1.0
        );
        gl.clear(gl.COLOR_BUFFER_BIT);
    }
    
    renderWall() {
        const gl = this.gl;
        
        const config = this.levelConfig[this.currentLevel];
        const wallAngle = config.wallAngle * Math.PI / 180;
        
        const wallHeight = config.targetHeight + 10;
        
        const wallModel = this.createMatrix();
        this.matrixScale(wallModel, 6, wallHeight, 0.5);
        this.matrixTranslate(wallModel, 0, wallHeight / 2, 0);
        this.matrixRotateX(wallModel, wallAngle);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, wallModel);
        gl.uniform3f(this.uniforms.color, 0.4, 0.35, 0.3);
        gl.uniform1f(this.uniforms.shininess, 10);
        
        this.drawGeometry(this.geometries.cube);
        
        for (let i = 0; i < 20; i++) {
            const y = (i - 5) * 5;
            const x = (i % 2 === 0 ? -1 : 1) * 2;
            
            const rockModel = this.createMatrix();
            this.matrixTranslate(rockModel, x, y, 0.25);
            this.matrixScale(rockModel, 0.3, 0.4, 0.2);
            
            gl.uniformMatrix4fv(this.uniforms.model, false, rockModel);
            gl.uniform3f(this.uniforms.color, 0.35, 0.3, 0.25);
            
            this.drawGeometry(this.geometries.sphere);
        }
    }
    
    renderHolds() {
        const gl = this.gl;
        
        for (const hold of this.holds) {
            if (hold.y < this.camera.y - 10 || hold.y > this.camera.y + 20) continue;
            
            const model = this.createMatrix();
            this.matrixTranslate(model, hold.x, hold.y, 0.1);
            
            const size = hold.size;
            this.matrixScale(model, size, size * 0.5, size * 0.8);
            
            gl.uniformMatrix4fv(this.uniforms.model, false, model);
            
            if (hold.isEnd) {
                gl.uniform3f(this.uniforms.color, 0.3, 0.9, 0.5);
            } else if (hold.color) {
                gl.uniform3fv(this.uniforms.color, hold.color);
            } else {
                gl.uniform3f(this.uniforms.color, 0.9, 0.6, 0.4);
            }
            
            gl.uniform1f(this.uniforms.shininess, 30);
            
            this.drawGeometry(this.geometries.cylinder);
        }
    }
    
    renderObstacles() {
        const gl = this.gl;
        
        for (const obs of this.obstacles) {
            if (obs.y < this.camera.y - 10 || obs.y > this.camera.y + 20) continue;
            
            const model = this.createMatrix();
            this.matrixTranslate(model, obs.x, obs.y, 0.1);
            this.matrixScale(model, obs.size, obs.size, obs.size);
            
            gl.uniformMatrix4fv(this.uniforms.model, false, model);
            
            if (obs.type === 'thorn') {
                gl.uniform3f(this.uniforms.color, 0.8, 0.2, 0.2);
                this.matrixScale(model, 1, 2, 1);
                this.drawGeometry(this.geometries.sphere);
            } else {
                gl.uniform3f(this.uniforms.color, 0.5, 0.45, 0.4);
                this.drawGeometry(this.geometries.cube);
            }
        }
    }
    
    renderPowerUps() {
        const gl = this.gl;
        
        for (const powerUp of this.powerUps) {
            if (powerUp.collected) continue;
            if (powerUp.y < this.camera.y - 10 || powerUp.y > this.camera.y + 20) continue;
            
            const model = this.createMatrix();
            this.matrixTranslate(model, powerUp.x, powerUp.y + Math.sin(performance.now() / 500) * 0.2, 0.3);
            this.matrixRotateY(model, powerUp.rotation);
            this.matrixScale(model, 0.2, 0.2, 0.2);
            
            gl.uniformMatrix4fv(this.uniforms.model, false, model);
            gl.uniform3f(this.uniforms.color, 1.0, 0.8, 0.2);
            gl.uniform1f(this.uniforms.shininess, 50);
            
            this.drawGeometry(this.geometries.sphere);
        }
    }
    
    renderPlayer() {
        const gl = this.gl;
        
        const skin = this.skins[this.player.skin];
        const skinColor = skin.color;
        const skinTone = [0.95, 0.85, 0.75];
        
        const baseX = this.player.x;
        const baseY = this.player.y;
        const baseZ = 0.3;
        
        let bodySwing = 0;
        let climbT = 0;
        let isLeftArmActive = false;
        let isRightArmActive = false;
        
        if (this.player.isClimbing) {
            climbT = this.player.climbProgress;
            bodySwing = Math.sin(climbT * Math.PI) * 0.2;
            
            if (this.player.climbDirection === 'left') {
                isLeftArmActive = true;
            } else {
                isRightArmActive = true;
            }
        }
        
        this.renderHumanBody(gl, baseX, baseY, baseZ, skinColor, skinTone, bodySwing, climbT, isLeftArmActive, isRightArmActive);
    }
    
    renderHumanBody(gl, baseX, baseY, baseZ, bodyColor, skinTone, bodySwing, climbT, isLeftArmActive, isRightArmActive) {
        const headY = baseY + 1.1;
        const neckY = baseY + 0.85;
        const chestY = baseY + 0.55;
        const waistY = baseY + 0.2;
        const hipY = baseY;
        
        const headModel = this.createMatrix();
        this.matrixTranslate(headModel, baseX, headY, baseZ);
        this.matrixRotateX(headModel, bodySwing * 0.5);
        this.matrixScale(headModel, 0.18, 0.2, 0.18);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, headModel);
        gl.uniform3fv(this.uniforms.color, skinTone);
        gl.uniform1f(this.uniforms.shininess, 10);
        this.drawGeometry(this.geometries.sphere);
        
        this.renderClimbingHelmet(gl, baseX, headY, baseZ, bodySwing);
        
        this.renderFace(gl, baseX, headY, baseZ, bodySwing);
        
        const neckModel = this.createMatrix();
        this.matrixTranslate(neckModel, baseX, neckY, baseZ);
        this.matrixScale(neckModel, 0.08, 0.12, 0.08);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, neckModel);
        gl.uniform3fv(this.uniforms.color, skinTone);
        this.drawGeometry(this.geometries.cylinder);
        
        const chestModel = this.createMatrix();
        this.matrixTranslate(chestModel, baseX, chestY, baseZ);
        this.matrixRotateX(chestModel, bodySwing);
        this.matrixScale(chestModel, 0.28, 0.25, 0.18);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, chestModel);
        gl.uniform3fv(this.uniforms.color, bodyColor);
        this.drawGeometry(this.geometries.cube);
        
        this.renderClimbingHarness(gl, baseX, chestY, waistY, baseZ, bodySwing);
        
        const waistModel = this.createMatrix();
        this.matrixTranslate(waistModel, baseX, waistY, baseZ);
        this.matrixRotateX(waistModel, bodySwing * 0.7);
        this.matrixScale(waistModel, 0.22, 0.15, 0.15);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, waistModel);
        gl.uniform3fv(this.uniforms.color, [bodyColor[0] * 0.8, bodyColor[1] * 0.8, bodyColor[2] * 0.8]);
        this.drawGeometry(this.geometries.cube);
        
        this.renderChalkBag(gl, baseX, waistY, baseZ, bodySwing);
        
        this.renderArms(gl, baseX, chestY, baseZ, skinTone, bodySwing, climbT, isLeftArmActive, isRightArmActive);
        
        this.renderLegs(gl, baseX, hipY, baseZ, bodyColor, skinTone, bodySwing, climbT);
    }
    
    renderClimbingHelmet(gl, x, y, z, swing) {
        const helmetModel = this.createMatrix();
        this.matrixTranslate(helmetModel, x, y + 0.12, z);
        this.matrixRotateX(helmetModel, swing * 0.5);
        this.matrixScale(helmetModel, 0.22, 0.1, 0.2);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, helmetModel);
        gl.uniform3f(this.uniforms.color, 0.95, 0.95, 0.95);
        gl.uniform1f(this.uniforms.shininess, 50);
        this.drawGeometry(this.geometries.sphere);
        
        const helmetBrimModel = this.createMatrix();
        this.matrixTranslate(helmetBrimModel, x, y + 0.05, z + 0.12);
        this.matrixRotateX(helmetBrimModel, swing * 0.5 - 0.2);
        this.matrixScale(helmetBrimModel, 0.2, 0.02, 0.15);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, helmetBrimModel);
        gl.uniform3f(this.uniforms.color, 0.9, 0.9, 0.9);
        this.drawGeometry(this.geometries.cube);
        
        const helmetStripeModel = this.createMatrix();
        this.matrixTranslate(helmetStripeModel, x, y + 0.12, z - 0.02);
        this.matrixRotateX(helmetStripeModel, swing * 0.5);
        this.matrixScale(helmetStripeModel, 0.02, 0.08, 0.1);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, helmetStripeModel);
        gl.uniform3f(this.uniforms.color, 0.8, 0.2, 0.2);
        this.drawGeometry(this.geometries.cube);
    }
    
    renderClimbingHarness(gl, x, chestY, waistY, z, swing) {
        const waistBeltModel = this.createMatrix();
        this.matrixTranslate(waistBeltModel, x, waistY + 0.02, z);
        this.matrixRotateX(waistBeltModel, swing * 0.7);
        this.matrixScale(waistBeltModel, 0.25, 0.03, 0.18);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, waistBeltModel);
        gl.uniform3f(this.uniforms.color, 0.2, 0.2, 0.25);
        gl.uniform1f(this.uniforms.shininess, 30);
        this.drawGeometry(this.geometries.cube);
        
        const chestStrapLeftModel = this.createMatrix();
        this.matrixTranslate(chestStrapLeftModel, x - 0.12, chestY - 0.05, z);
        this.matrixRotateX(chestStrapLeftModel, swing);
        this.matrixRotateZ(chestStrapLeftModel, 0.3);
        this.matrixScale(chestStrapLeftModel, 0.02, 0.15, 0.05);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, chestStrapLeftModel);
        gl.uniform3f(this.uniforms.color, 0.25, 0.25, 0.3);
        this.drawGeometry(this.geometries.cube);
        
        const chestStrapRightModel = this.createMatrix();
        this.matrixTranslate(chestStrapRightModel, x + 0.12, chestY - 0.05, z);
        this.matrixRotateX(chestStrapRightModel, swing);
        this.matrixRotateZ(chestStrapRightModel, -0.3);
        this.matrixScale(chestStrapRightModel, 0.02, 0.15, 0.05);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, chestStrapRightModel);
        gl.uniform3f(this.uniforms.color, 0.25, 0.25, 0.3);
        this.drawGeometry(this.geometries.cube);
        
        const chestStrapCenterModel = this.createMatrix();
        this.matrixTranslate(chestStrapCenterModel, x, chestY - 0.12, z);
        this.matrixRotateX(chestStrapCenterModel, swing);
        this.matrixScale(chestStrapCenterModel, 0.15, 0.02, 0.04);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, chestStrapCenterModel);
        gl.uniform3f(this.uniforms.color, 0.25, 0.25, 0.3);
        this.drawGeometry(this.geometries.cube);
        
        const gearLoopLeftModel = this.createMatrix();
        this.matrixTranslate(gearLoopLeftModel, x - 0.15, waistY - 0.02, z + 0.05);
        this.matrixRotateX(gearLoopLeftModel, swing * 0.7);
        this.matrixScale(gearLoopLeftModel, 0.04, 0.02, 0.06);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, gearLoopLeftModel);
        gl.uniform3f(this.uniforms.color, 0.5, 0.5, 0.5);
        this.drawGeometry(this.geometries.cube);
        
        const gearLoopRightModel = this.createMatrix();
        this.matrixTranslate(gearLoopRightModel, x + 0.15, waistY - 0.02, z + 0.05);
        this.matrixRotateX(gearLoopRightModel, swing * 0.7);
        this.matrixScale(gearLoopRightModel, 0.04, 0.02, 0.06);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, gearLoopRightModel);
        gl.uniform3f(this.uniforms.color, 0.5, 0.5, 0.5);
        this.drawGeometry(this.geometries.cube);
        
        const carabinerModel = this.createMatrix();
        this.matrixTranslate(carabinerModel, x, waistY + 0.05, z + 0.08);
        this.matrixRotateX(carabinerModel, swing * 0.7);
        this.matrixScale(carabinerModel, 0.03, 0.06, 0.01);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, carabinerModel);
        gl.uniform3f(this.uniforms.color, 0.7, 0.7, 0.75);
        gl.uniform1f(this.uniforms.shininess, 80);
        this.drawGeometry(this.geometries.cylinder);
    }
    
    renderChalkBag(gl, x, y, z, swing) {
        const bagModel = this.createMatrix();
        this.matrixTranslate(bagModel, x - 0.18, y - 0.08, z - 0.02);
        this.matrixRotateX(bagModel, swing * 0.7);
        this.matrixScale(bagModel, 0.06, 0.08, 0.06);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, bagModel);
        gl.uniform3f(this.uniforms.color, 0.3, 0.3, 0.35);
        gl.uniform1f(this.uniforms.shininess, 10);
        this.drawGeometry(this.geometries.cylinder);
        
        const bagTopModel = this.createMatrix();
        this.matrixTranslate(bagTopModel, x - 0.18, y - 0.02, z - 0.02);
        this.matrixRotateX(bagTopModel, swing * 0.7);
        this.matrixScale(bagTopModel, 0.05, 0.01, 0.05);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, bagTopModel);
        gl.uniform3f(this.uniforms.color, 0.95, 0.95, 0.95);
        this.drawGeometry(this.geometries.cylinder);
    }
    
    renderFace(gl, x, y, z, swing) {
        const eyeOffsetX = 0.06;
        const eyeOffsetY = 0.02;
        const eyeOffsetZ = 0.16;
        
        const leftEyeModel = this.createMatrix();
        this.matrixTranslate(leftEyeModel, x - eyeOffsetX, y + eyeOffsetY, z + eyeOffsetZ);
        this.matrixRotateX(leftEyeModel, swing * 0.5);
        this.matrixScale(leftEyeModel, 0.04, 0.04, 0.02);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, leftEyeModel);
        gl.uniform3f(this.uniforms.color, 0.2, 0.2, 0.3);
        this.drawGeometry(this.geometries.sphere);
        
        const rightEyeModel = this.createMatrix();
        this.matrixTranslate(rightEyeModel, x + eyeOffsetX, y + eyeOffsetY, z + eyeOffsetZ);
        this.matrixRotateX(rightEyeModel, swing * 0.5);
        this.matrixScale(rightEyeModel, 0.04, 0.04, 0.02);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, rightEyeModel);
        gl.uniform3f(this.uniforms.color, 0.2, 0.2, 0.3);
        this.drawGeometry(this.geometries.sphere);
        
        const mouthModel = this.createMatrix();
        this.matrixTranslate(mouthModel, x, y - 0.05, z + 0.15);
        this.matrixRotateX(mouthModel, swing * 0.5);
        this.matrixScale(mouthModel, 0.05, 0.02, 0.01);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, mouthModel);
        gl.uniform3f(this.uniforms.color, 0.8, 0.3, 0.3);
        this.drawGeometry(this.geometries.cube);
    }
    
    renderArms(gl, baseX, chestY, baseZ, skinTone, bodySwing, climbT, isLeftArmActive, isRightArmActive) {
        const shoulderOffsetX = 0.25;
        const shoulderOffsetY = 0.05;
        
        this.renderArm(gl, 
            baseX - shoulderOffsetX, chestY + shoulderOffsetY, baseZ,
            true, isLeftArmActive, skinTone, bodySwing, climbT);
        
        this.renderArm(gl,
            baseX + shoulderOffsetX, chestY + shoulderOffsetY, baseZ,
            false, isRightArmActive, skinTone, bodySwing, climbT);
    }
    
    renderArm(gl, shoulderX, shoulderY, shoulderZ, isLeft, isActive, skinTone, bodySwing, climbT) {
        const side = isLeft ? -1 : 1;
        
        let upperArmAngle = 0.3;
        let forearmAngle = 0.5;
        let handX = shoulderX + side * 0.3;
        let handY = shoulderY - 0.3;
        
        if (isActive) {
            const reachAngle = Math.sin(climbT * Math.PI) * 1.0;
            upperArmAngle = 0.5 + reachAngle;
            forearmAngle = 0.3 + Math.sin(climbT * Math.PI) * 0.5;
            
            if (this.player.isClimbing && this.player.nextHold) {
                const startHold = this.player.currentHold;
                const endHold = this.player.nextHold;
                handX = this.lerp(startHold.x, endHold.x, climbT);
                handY = this.lerp(startHold.y + 0.3, endHold.y + 0.3, climbT);
            }
        }
        
        const upperArmModel = this.createMatrix();
        this.matrixTranslate(upperArmModel, shoulderX, shoulderY, shoulderZ);
        this.matrixRotateZ(upperArmModel, upperArmAngle * side);
        this.matrixRotateX(upperArmModel, bodySwing * 0.8);
        this.matrixTranslate(upperArmModel, side * 0.08, -0.12, 0);
        this.matrixScale(upperArmModel, 0.08, 0.2, 0.08);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, upperArmModel);
        gl.uniform3fv(this.uniforms.color, skinTone);
        gl.uniform1f(this.uniforms.shininess, 10);
        this.drawGeometry(this.geometries.cylinder);
        
        const elbowX = shoulderX + Math.sin(upperArmAngle) * 0.25 * side;
        const elbowY = shoulderY - Math.cos(upperArmAngle) * 0.25;
        
        const forearmModel = this.createMatrix();
        this.matrixTranslate(forearmModel, elbowX, elbowY, shoulderZ);
        this.matrixRotateZ(forearmModel, forearmAngle * side);
        this.matrixRotateX(forearmModel, bodySwing * 0.6);
        this.matrixTranslate(forearmModel, side * 0.06, -0.1, 0);
        this.matrixScale(forearmModel, 0.07, 0.18, 0.07);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, forearmModel);
        gl.uniform3fv(this.uniforms.color, skinTone);
        this.drawGeometry(this.geometries.cylinder);
        
        const handModel = this.createMatrix();
        this.matrixTranslate(handModel, handX, handY, shoulderZ + 0.05);
        this.matrixScale(handModel, 0.08, 0.06, 0.08);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, handModel);
        gl.uniform3fv(this.uniforms.color, skinTone);
        this.drawGeometry(this.geometries.sphere);
    }
    
    renderLegs(gl, baseX, hipY, baseZ, bodyColor, skinTone, bodySwing, climbT) {
        const hipOffsetX = 0.12;
        
        let leftLegSwing = 0;
        let rightLegSwing = 0;
        
        if (this.player.isClimbing) {
            leftLegSwing = Math.sin(climbT * Math.PI) * 0.2;
            rightLegSwing = -Math.sin(climbT * Math.PI) * 0.2;
        }
        
        this.renderLeg(gl,
            baseX - hipOffsetX, hipY, baseZ,
            true, leftLegSwing, bodyColor, skinTone, bodySwing);
        
        this.renderLeg(gl,
            baseX + hipOffsetX, hipY, baseZ,
            false, rightLegSwing, bodyColor, skinTone, bodySwing);
    }
    
    renderLeg(gl, hipX, hipY, hipZ, isLeft, swing, bodyColor, skinTone, bodySwing) {
        const side = isLeft ? -1 : 1;
        
        const thighColor = [bodyColor[0] * 0.85, bodyColor[1] * 0.85, bodyColor[2] * 0.85];
        
        const thighModel = this.createMatrix();
        this.matrixTranslate(thighModel, hipX, hipY, hipZ);
        this.matrixRotateX(thighModel, -0.2 + swing + bodySwing * 0.3);
        this.matrixTranslate(thighModel, 0, -0.2, 0);
        this.matrixScale(thighModel, 0.1, 0.35, 0.1);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, thighModel);
        gl.uniform3fv(this.uniforms.color, thighColor);
        gl.uniform1f(this.uniforms.shininess, 10);
        this.drawGeometry(this.geometries.cylinder);
        
        const kneeX = hipX;
        const kneeY = hipY - 0.35;
        
        const calfModel = this.createMatrix();
        this.matrixTranslate(calfModel, kneeX, kneeY, hipZ);
        this.matrixRotateX(calfModel, 0.1 - swing * 0.5 + bodySwing * 0.2);
        this.matrixTranslate(calfModel, 0, -0.18, 0);
        this.matrixScale(calfModel, 0.09, 0.3, 0.09);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, calfModel);
        gl.uniform3fv(this.uniforms.color, thighColor);
        this.drawGeometry(this.geometries.cylinder);
        
        const footModel = this.createMatrix();
        this.matrixTranslate(footModel, kneeX, kneeY - 0.35, hipZ + 0.1);
        this.matrixScale(footModel, 0.12, 0.06, 0.2);
        
        gl.uniformMatrix4fv(this.uniforms.model, false, footModel);
        gl.uniform3f(this.uniforms.color, 0.3, 0.3, 0.35);
        this.drawGeometry(this.geometries.cube);
    }
    
    renderParticles() {
        const gl = this.gl;
        
        for (const p of this.particles) {
            const model = this.createMatrix();
            this.matrixTranslate(model, p.x, p.y, p.z);
            this.matrixScale(model, p.size, p.size, p.size);
            
            gl.uniformMatrix4fv(this.uniforms.model, false, model);
            gl.uniform3fv(this.uniforms.color, p.color);
            gl.uniform1f(this.uniforms.shininess, 10);
            
            this.drawGeometry(this.geometries.sphere);
        }
    }
    
    drawGeometry(geometry) {
        const gl = this.gl;
        
        gl.bindBuffer(gl.ARRAY_BUFFER, geometry.position);
        gl.enableVertexAttribArray(this.attribs.position);
        gl.vertexAttribPointer(this.attribs.position, 3, gl.FLOAT, false, 0, 0);
        
        gl.bindBuffer(gl.ARRAY_BUFFER, geometry.normal);
        gl.enableVertexAttribArray(this.attribs.normal);
        gl.vertexAttribPointer(this.attribs.normal, 3, gl.FLOAT, false, 0, 0);
        
        gl.bindBuffer(gl.ARRAY_BUFFER, geometry.texCoord);
        gl.enableVertexAttribArray(this.attribs.texCoord);
        gl.vertexAttribPointer(this.attribs.texCoord, 2, gl.FLOAT, false, 0, 0);
        
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geometry.index);
        gl.drawElements(gl.TRIANGLES, geometry.indexCount, gl.UNSIGNED_SHORT, 0);
    }
    
    createPerspectiveMatrix(fov, aspect, near, far) {
        const f = 1.0 / Math.tan(fov * Math.PI / 360);
        const nf = 1 / (near - far);
        
        return new Float32Array([
            f / aspect, 0, 0, 0,
            0, f, 0, 0,
            0, 0, (far + near) * nf, -1,
            0, 0, 2 * far * near * nf, 0
        ]);
    }
    
    createLookAtMatrix(eye, target, up) {
        const zAxis = this.normalize([
            eye[0] - target[0],
            eye[1] - target[1],
            eye[2] - target[2]
        ]);
        const xAxis = this.normalize(this.cross(up, zAxis));
        const yAxis = this.cross(zAxis, xAxis);
        
        return new Float32Array([
            xAxis[0], yAxis[0], zAxis[0], 0,
            xAxis[1], yAxis[1], zAxis[1], 0,
            xAxis[2], yAxis[2], zAxis[2], 0,
            -this.dot(xAxis, eye), -this.dot(yAxis, eye), -this.dot(zAxis, eye), 1
        ]);
    }
    
    normalize(v) {
        const len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
        return [v[0] / len, v[1] / len, v[2] / len];
    }
    
    cross(a, b) {
        return [
            a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0]
        ];
    }
    
    dot(a, b) {
        return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    }
    
    createMatrix() {
        return new Float32Array([
            1, 0, 0, 0,
            0, 1, 0, 0,
            0, 0, 1, 0,
            0, 0, 0, 1
        ]);
    }
    
    matrixTranslate(m, x, y, z) {
        m[12] += m[0] * x + m[4] * y + m[8] * z;
        m[13] += m[1] * x + m[5] * y + m[9] * z;
        m[14] += m[2] * x + m[6] * y + m[10] * z;
        m[15] += m[3] * x + m[7] * y + m[11] * z;
    }
    
    matrixScale(m, x, y, z) {
        m[0] *= x; m[1] *= x; m[2] *= x; m[3] *= x;
        m[4] *= y; m[5] *= y; m[6] *= y; m[7] *= y;
        m[8] *= z; m[9] *= z; m[10] *= z; m[11] *= z;
    }
    
    matrixRotateX(m, angle) {
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7];
        const m8 = m[8], m9 = m[9], m10 = m[10], m11 = m[11];
        
        m[4] = m4 * c + m8 * s;
        m[5] = m5 * c + m9 * s;
        m[6] = m6 * c + m10 * s;
        m[7] = m7 * c + m11 * s;
        m[8] = m8 * c - m4 * s;
        m[9] = m9 * c - m5 * s;
        m[10] = m10 * c - m6 * s;
        m[11] = m11 * c - m7 * s;
    }
    
    matrixRotateY(m, angle) {
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3];
        const m8 = m[8], m9 = m[9], m10 = m[10], m11 = m[11];
        
        m[0] = m0 * c - m8 * s;
        m[1] = m1 * c - m9 * s;
        m[2] = m2 * c - m10 * s;
        m[3] = m3 * c - m11 * s;
        m[8] = m0 * s + m8 * c;
        m[9] = m1 * s + m9 * c;
        m[10] = m2 * s + m10 * c;
        m[11] = m3 * s + m11 * c;
    }
    
    togglePause() {
        if (this.gameState === 'playing') {
            this.gameState = 'paused';
            document.getElementById('pause-menu').classList.remove('hidden');
        } else if (this.gameState === 'paused') {
            this.gameState = 'playing';
            document.getElementById('pause-menu').classList.add('hidden');
        }
    }
    
    gameOver(reason) {
        this.gameState = 'gameOver';
        
        document.getElementById('final-height').textContent = Math.floor(this.reachedHeight) + 'm';
        
        const minutes = Math.floor(this.elapsedTime / 60);
        const seconds = Math.floor(this.elapsedTime % 60);
        document.getElementById('final-time').textContent = 
            minutes.toString().padStart(2, '0') + ':' + seconds.toString().padStart(2, '0');
        
        const stats = this.levelStats[this.currentLevel];
        stats.bestHeight = Math.max(stats.bestHeight, this.reachedHeight);
        
        this.saveGameData();
        
        document.getElementById('hud').classList.add('hidden');
        document.getElementById('pause-btn').classList.add('hidden');
        document.getElementById('game-over').classList.remove('hidden');
    }
    
    levelComplete() {
        this.gameState = 'levelComplete';
        
        const stats = this.levelStats[this.currentLevel];
        stats.completed = true;
        
        const config = this.levelConfig[this.currentLevel];
        let medal = null;
        
        if (this.elapsedTime <= config.medalTimes.gold) {
            medal = 'gold';
            this.totalMedals.gold++;
        } else if (this.elapsedTime <= config.medalTimes.silver) {
            medal = 'silver';
            this.totalMedals.silver++;
        } else if (this.elapsedTime <= config.medalTimes.bronze) {
            medal = 'bronze';
            this.totalMedals.bronze++;
        }
        
        if (medal && (!stats.medal || this.getMedalValue(medal) > this.getMedalValue(stats.medal))) {
            stats.medal = medal;
        }
        
        if (!stats.bestTime || this.elapsedTime < stats.bestTime) {
            stats.bestTime = this.elapsedTime;
        }
        
        if (this.currentLevel < 12) {
            this.maxUnlockedLevel = Math.max(this.maxUnlockedLevel, this.currentLevel + 1);
        }
        
        this.unlockSkins();
        
        this.saveGameData();
        
        document.getElementById('complete-height').textContent = Math.floor(this.reachedHeight) + 'm';
        
        const minutes = Math.floor(this.elapsedTime / 60);
        const seconds = Math.floor(this.elapsedTime % 60);
        document.getElementById('complete-time').textContent = 
            minutes.toString().padStart(2, '0') + ':' + seconds.toString().padStart(2, '0');
        
        this.renderMedals(medal);
        
        const nextBtn = document.getElementById('next-level-btn');
        if (this.currentLevel >= 12) {
            nextBtn.textContent = '恭喜通关！';
            nextBtn.disabled = true;
        } else {
            nextBtn.textContent = '下一关';
            nextBtn.disabled = false;
        }
        
        document.getElementById('hud').classList.add('hidden');
        document.getElementById('pause-btn').classList.add('hidden');
        document.getElementById('level-complete').classList.remove('hidden');
    }
    
    getMedalValue(medal) {
        const values = { bronze: 1, silver: 2, gold: 3 };
        return values[medal] || 0;
    }
    
    renderMedals(currentMedal) {
        const container = document.getElementById('medal-display');
        container.innerHTML = '';
        
        const medals = [
            { type: 'bronze', class: 'medal-bronze', emoji: '🥉' },
            { type: 'silver', class: 'medal-silver', emoji: '🥈' },
            { type: 'gold', class: 'medal-gold', emoji: '🥇' }
        ];
        
        for (const medal of medals) {
            const div = document.createElement('div');
            div.className = `medal ${medal.class}`;
            if (this.getMedalValue(currentMedal) >= this.getMedalValue(medal.type)) {
                div.classList.add('earned');
            }
            div.textContent = medal.emoji;
            container.appendChild(div);
        }
    }
    
    unlockSkins() {
        if (this.currentLevel >= 3 && !this.skins[1].unlocked) {
            this.skins[1].unlocked = true;
        }
        if (this.currentLevel >= 6 && !this.skins[2].unlocked) {
            this.skins[2].unlocked = true;
        }
        if (this.currentLevel >= 9 && !this.skins[3].unlocked) {
            this.skins[3].unlocked = true;
        }
        if (this.currentLevel >= 12 && !this.skins[4].unlocked) {
            this.skins[4].unlocked = true;
        }
        
        if (this.totalMedals.gold > 0 && !this.skins[5].unlocked) {
            this.skins[5].unlocked = true;
        }
    }
    
    restartLevel() {
        this.hideAllMenus();
        this.startGame(this.currentLevel);
    }
    
    nextLevel() {
        if (this.currentLevel < 12) {
            this.currentLevel++;
            this.hideAllMenus();
            this.startGame(this.currentLevel);
        }
    }
    
    quitToMenu() {
        this.gameState = 'menu';
        this.showMainMenu();
    }
    
    hideAllMenus() {
        document.getElementById('start-menu').classList.add('hidden');
        document.getElementById('level-select').classList.add('hidden');
        document.getElementById('skins-menu').classList.add('hidden');
        document.getElementById('stats-menu').classList.add('hidden');
        document.getElementById('pause-menu').classList.add('hidden');
        document.getElementById('game-over').classList.add('hidden');
        document.getElementById('level-complete').classList.add('hidden');
    }
    
    showMainMenu() {
        this.hideAllMenus();
        document.getElementById('hud').classList.add('hidden');
        document.getElementById('pause-btn').classList.add('hidden');
        document.getElementById('start-menu').classList.remove('hidden');
        this.gameState = 'menu';
    }
    
    showLevelSelect() {
        this.hideAllMenus();
        this.renderLevelGrid();
        document.getElementById('level-select').classList.remove('hidden');
    }
    
    renderLevelGrid() {
        const container = document.getElementById('level-grid');
        container.innerHTML = '';
        
        for (let i = 1; i <= 12; i++) {
            const btn = document.createElement('button');
            btn.className = 'level-btn';
            
            const isUnlocked = i <= this.maxUnlockedLevel;
            const stats = this.levelStats[i];
            
            if (stats.completed) {
                btn.classList.add('completed');
            }
            
            if (!isUnlocked) {
                btn.classList.add('locked');
                btn.disabled = true;
            }
            
            const numberDiv = document.createElement('div');
            numberDiv.className = 'level-number';
            numberDiv.textContent = isUnlocked ? i : '';
            btn.appendChild(numberDiv);
            
            const starsDiv = document.createElement('div');
            starsDiv.className = 'level-stars';
            if (stats.completed) {
                const starCount = stats.medal === 'gold' ? 3 : 
                                   stats.medal === 'silver' ? 2 : 
                                   stats.medal === 'bronze' ? 1 : 0;
                starsDiv.textContent = '⭐'.repeat(starCount);
            }
            btn.appendChild(starsDiv);
            
            if (isUnlocked) {
                btn.addEventListener('click', () => this.startGame(i));
            }
            
            container.appendChild(btn);
        }
    }
    
    showSkinsMenu() {
        this.hideAllMenus();
        this.renderSkinsGrid();
        document.getElementById('skins-menu').classList.remove('hidden');
    }
    
    renderSkinsGrid() {
        const container = document.getElementById('skins-grid');
        container.innerHTML = '';
        
        for (const skin of this.skins) {
            const card = document.createElement('div');
            card.className = 'skin-card';
            
            if (!skin.unlocked) {
                card.classList.add('locked');
            }
            
            if (skin.id === this.player.skin) {
                card.classList.add('selected');
            }
            
            const preview = document.createElement('div');
            preview.className = 'skin-preview';
            preview.textContent = skin.emoji;
            preview.style.backgroundColor = `rgb(${skin.color[0] * 255}, ${skin.color[1] * 255}, ${skin.color[2] * 255})`;
            card.appendChild(preview);
            
            const nameDiv = document.createElement('div');
            nameDiv.className = 'skin-name';
            nameDiv.textContent = skin.name;
            card.appendChild(nameDiv);
            
            const conditionDiv = document.createElement('div');
            conditionDiv.className = 'skin-unlock-condition';
            conditionDiv.textContent = skin.unlocked ? '已解锁' : skin.condition;
            card.appendChild(conditionDiv);
            
            if (skin.unlocked) {
                card.addEventListener('click', () => {
                    this.player.skin = skin.id;
                    this.saveGameData();
                    this.renderSkinsGrid();
                });
            }
            
            container.appendChild(card);
        }
    }
    
    showStatsMenu() {
        this.hideAllMenus();
        this.renderStatsContent();
        document.getElementById('stats-menu').classList.remove('hidden');
    }
    
    renderStatsContent() {
        const container = document.getElementById('stats-content');
        container.innerHTML = '';
        
        const overviewSection = document.createElement('div');
        overviewSection.className = 'stats-section';
        overviewSection.innerHTML = `
            <h3 class="stats-section-title">游戏概览</h3>
            <table class="stats-table">
                <tr><th>总勋章</th><td>🥇 ${this.totalMedals.gold} &nbsp; 🥈 ${this.totalMedals.silver} &nbsp; 🥉 ${this.totalMedals.bronze}</td></tr>
                <tr><th>已解锁关卡</th><td>${this.maxUnlockedLevel} / 12</td></tr>
                <tr><th>已解锁皮肤</th><td>${this.skins.filter(s => s.unlocked).length} / ${this.skins.length}</td></tr>
            </table>
        `;
        container.appendChild(overviewSection);
        
        const levelsSection = document.createElement('div');
        levelsSection.className = 'stats-section';
        levelsSection.innerHTML = `<h3 class="stats-section-title">关卡记录</h3>`;
        
        const table = document.createElement('table');
        table.className = 'stats-table';
        table.innerHTML = `
            <tr>
                <th>关卡</th>
                <th>状态</th>
                <th>最佳用时</th>
                <th>最高高度</th>
                <th>勋章</th>
            </tr>
        `;
        
        for (let i = 1; i <= 12; i++) {
            const stats = this.levelStats[i];
            const tr = document.createElement('tr');
            
            let bestTimeText = '-';
            if (stats.bestTime) {
                const min = Math.floor(stats.bestTime / 60);
                const sec = Math.floor(stats.bestTime % 60);
                bestTimeText = `${min}:${sec.toString().padStart(2, '0')}`;
            }
            
            const medalEmoji = stats.medal === 'gold' ? '🥇' :
                              stats.medal === 'silver' ? '🥈' :
                              stats.medal === 'bronze' ? '🥉' : '-';
            
            tr.innerHTML = `
                <td>${i}</td>
                <td>${stats.completed ? '✅ 已完成' : '⏳ 未完成'}</td>
                <td class="best-time">${bestTimeText}</td>
                <td>${Math.floor(stats.bestHeight)}m</td>
                <td>${medalEmoji}</td>
            `;
            table.appendChild(tr);
        }
        
        levelsSection.appendChild(table);
        container.appendChild(levelsSection);
    }
    
    renderMenu() {
        this.renderMenuBackground();
        if (this.gameState === 'menu') {
            this.animationFrame = requestAnimationFrame(() => this.renderMenu());
        }
    }
    
    resizeCanvas() {
        const container = document.getElementById('game-container');
        this.canvas.width = container.clientWidth;
        this.canvas.height = container.clientHeight;
    }
    
    saveGameData() {
        const data = {
            maxUnlockedLevel: this.maxUnlockedLevel,
            currentSkin: this.player.skin,
            skins: this.skins.map(s => ({ id: s.id, unlocked: s.unlocked })),
            levelStats: this.levelStats,
            totalMedals: this.totalMedals
        };
        
        try {
            localStorage.setItem('rockClimbingGame', JSON.stringify(data));
        } catch (e) {
            console.warn('无法保存游戏数据:', e);
        }
    }
    
    loadGameData() {
        try {
            const saved = localStorage.getItem('rockClimbingGame');
            if (saved) {
                const data = JSON.parse(saved);
                
                this.maxUnlockedLevel = data.maxUnlockedLevel || 1;
                this.player.skin = data.currentSkin || 0;
                
                if (data.skins) {
                    for (const savedSkin of data.skins) {
                        const skin = this.skins.find(s => s.id === savedSkin.id);
                        if (skin) {
                            skin.unlocked = savedSkin.unlocked;
                        }
                    }
                }
                
                if (data.levelStats) {
                    for (const key in data.levelStats) {
                        if (this.levelStats[key]) {
                            this.levelStats[key] = data.levelStats[key];
                        }
                    }
                }
                
                if (data.totalMedals) {
                    this.totalMedals = data.totalMedals;
                }
            }
        } catch (e) {
            console.warn('无法加载游戏数据:', e);
        }
    }
}

window.addEventListener('DOMContentLoaded', () => {
    new RockClimbingGame();
});