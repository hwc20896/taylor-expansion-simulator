'use strict';

/* ============================== 数学定义 ============================== */

//  DP 建表
const FACTORIAL = (() => {
    const table = [1];
    for (let k = 1; k <= 12; k++) table[k] = table[k - 1] * k;
    return table;
})();

/**
 * 每个基础函数需要提供：
 *   latex             公式的 LaTeX
 *   build(u)          传给 GeoGebra 的函数表达式；u 用于把弧度换算成 GeoGebra 当前的角度单位
 *   derivativeAt(k,a) 第 k 阶导数在 x = a 处的值
 *   valueLatex(aText) 图例中 A 点的函数值写法，aText 是已格式化的展开点
 *   isValidBasePoint  该展开点是否合法
 *   invalidTip        展开点不合法时的提示（含 LaTeX）
 */
const FUNCTIONS = {
    'sin(x)': {
        latex: '\\sin x',
        build: (u) => `sin(x*${u})`,
        //  \left. \frac{d^n}{dx^n} \sin x \right|_{x=a} = \sin(a + \frac{n\pi}{2})
        derivativeAt: (k, a) => Math.sin(a + k * Math.PI / 2),
        valueLatex: (aText) => `\\sin(${aText})`,
        isValidBasePoint: () => true,
    },
    'cos(x)': {
        latex: '\\cos x',
        build: (u) => `cos(x*${u})`,
        //  \left. \frac{d^n}{dx^n} \cos x \right|_{x=a} = \cos(a + \frac{n\pi}{2})
        derivativeAt: (k, a) => Math.cos(a + k * Math.PI / 2),
        valueLatex: (aText) => `\\cos(${aText})`,
        isValidBasePoint: () => true,
    },
    'ln(x)': {
        latex: '\\ln x',
        build: () => 'ln(x)',
        //  \left. \frac{d^n}{dx^n} \ln x \right|_{x=a} = (-1)^{n-1}\frac{(n-1)!}{a^n}
        derivativeAt: (k, a) => k === 0
            ? Math.log(a)
            : Math.pow(-1, k - 1) * FACTORIAL[k - 1] / Math.pow(a, k),
        valueLatex: (aText) => `\\ln(${aText})`,
        isValidBasePoint: (a) => a > 0,
        invalidTip: '\\(a\\) 必须大于 0，\\(\\ln x\\) 才能在 \\(x = a\\) 处展开。',
    },
    'exp(x)': {
        latex: 'e^x',
        build: () => 'e^x',
        //  \left. \frac{d^n}{dx^n} e^x \right|_{x=a} = e^a
        derivativeAt: (k, a) => Math.exp(a),
        valueLatex: (aText) => `e^{${aText}}`,
        isValidBasePoint: () => true,
        //  e^3 ≈ 20，展开点再大函数值会失控，曲线挤成一条竖线
        aRange: { min: -10, max: 3 },
    },
    '1/x': {
        latex: '\\frac{1}{x}',
        build: () => '1/x',
        //  \left. \frac{d^n}{dx^n} \frac{1}{x} \right|_{x=a} = (-1)^n \frac{n!}{a^{n+1}}
        derivativeAt: (k, a) => Math.pow(-1, k) * FACTORIAL[k] / Math.pow(a, k + 1),
        valueLatex: (aText) => `\\frac{1}{${aText}}`,
        isValidBasePoint: (a) => Math.abs(a) > 1e-9,
        invalidTip: '\\(a\\) 不能为 0，\\(f(x)=\\frac{1}{x}\\) 在 \\(x = 0\\) 处没有定义。',
    },
};

//  f(x) 在 x = a 处的 n 阶泰勒多项式系数：c_k = f^{(k)}(a) / k!
const taylorCoefficients = (def, a, n) => {
    const coefficients = [];
    for (let k = 0; k <= n; k++) {
        coefficients.push(def.derivativeAt(k, a) / FACTORIAL[k]);
    }
    return coefficients;
}

/* ============================== 数值格式化 ============================== */

//  展开点 a 来自步长为 0.1 的滑动条，最多保留一位小数
const formatDecimal = (value, digits = 1) => {
    const text = Number(value.toFixed(digits)).toString();
    return text === '-0' ? '0' : text;
}

//  把正数还原成简单分数（只接受误差极小的结果，避免把无理数显示成奇怪分数）
const approximateFraction = (value, maxDenominator) => {
    let x = value;
    let h0 = 0, h1 = 1, k0 = 1, k1 = 0;

    for (let i = 0; i < 24; i++) {
        const integerPart = Math.floor(x);
        const h2 = integerPart * h1 + h0;
        const k2 = integerPart * k1 + k0;
        if (k2 > maxDenominator) return null;

        h0 = h1; h1 = h2;
        k0 = k1; k1 = k2;

        const rest = x - integerPart;
        if (rest < 1e-12) break;
        x = 1 / rest;
        if (!Number.isFinite(x)) break;
    }

    if (k1 === 0) return null;
    if (Math.abs(h1 / k1 - value) > 1e-12 * Math.max(1, value)) return null;
    return { numerator: h1, denominator: k1 };
}

//  正数的普通 LaTeX 表示，过大或过小时改用科学计数法；
//  exact 表示该写法与原值完全一致（用于决定公式用 = 还是 \approx）
const numberToLatex = (value) => {
    if (value === 0) return { latex: '0', exact: true };

    if (value >= 1e6 || value < 1e-4) {
        let exponent = Math.floor(Math.log10(value));
        let mantissa = Number((value / Math.pow(10, exponent)).toPrecision(4));
        //  四舍五入可能把 9.999 进位成 10，需要顺带修正指数
        if (mantissa >= 10) {
            mantissa /= 10;
            exponent += 1;
        }
        const exact = Math.abs(mantissa * Math.pow(10, exponent) - value) <= 1e-12 * value;
        return { latex: `${mantissa}\\times 10^{${exponent}}`, exact };
    }

    const rounded = Number(value.toPrecision(4));
    return {
        latex: rounded.toString(),
        exact: Math.abs(rounded - value) <= 1e-12 * Math.max(1, value),
    };
}

//  正系数转 LaTeX：优先显示分数，其次小数；exact 含义同 numberToLatex
const coefficientToLatex = (value, k) => {
    //  形如 1 \cdot x^k 的系数 1 直接省略
    if (k > 0 && Math.abs(value - 1) < 1e-9) return { latex: '', exact: true };

    //  1/6、1/120、1/3628800 这类倒数形式最常见（阶乘与幂次系数）
    const reciprocal = 1 / value;
    const rounded = Math.round(reciprocal);
    if (rounded > 1 && rounded <= FACTORIAL[7] && Math.abs(reciprocal - rounded) < 1e-9 * rounded) {
        return { latex: `\\frac{1}{${rounded}}`, exact: true };
    }

    const fraction = approximateFraction(value, 40320);
    if (fraction && fraction.denominator > 1) {
        return { latex: `\\frac{${fraction.numerator}}{${fraction.denominator}}`, exact: true };
    }

    return numberToLatex(value);
}

//  (x - a)^k 部分；a = 0 时简写成 x^k
const powerFactorToLatex = (k, a) => {
    if (k === 0) return '';

    let base;
    if (Math.abs(a) < 1e-12) {
        base = 'x';
    } else if (a > 0) {
        base = `\\left(x - \\textcolor{#d63031}{${formatDecimal(a)}}\\right)`;
    } else {
        base = `\\left(x + \\textcolor{#d63031}{${formatDecimal(-a)}}\\right)`;
    }
    return k === 1 ? base : `${base}^{${k}}`;
}

const visualWidth = (latex) => latex
    .replace(/\\left|\\right/g, '')
    .replace(/\\frac\{([^{}]+)}\{([^{}]+)}/g, '$1/$2')
    .replace(/\\times/g, '×')
    .replace(/\\[a-zA-Z]+/g, 'x')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, '')
    .length;

const polynomialToLatex = (coefficients, a, lhs = null) => {
    const terms = [];

    coefficients.forEach((coefficient, k) => {
        if (!Number.isFinite(coefficient) || Math.abs(coefficient) < 1e-12) return;

        const { latex, exact } = coefficientToLatex(Math.abs(coefficient), k);
        const body = latex + powerFactorToLatex(k, a);
        terms.push({
            negative: coefficient < 0,
            body,
            exact,
            // 正负号加空格的宽度也计入
            width: visualWidth(body) + 3,
        });
    });

    const joinLine = (line, leadingSign) => line.map((term, index) => {
        if (index === 0) {
            // 行首：负号总是保留，正号只在续行补齐
            return term.negative ? `-${term.body}` : `${leadingSign}${term.body}`;
        }
        return (term.negative ? ' - ' : ' + ') + term.body;
    }).join('');

    if (!terms.length) return lhs ? `${lhs} = 0` : '0';
    if (!lhs) return joinLine(terms, '');

    //  系数都能精确写出（如 a = 0 时的 sin、a = 1 时的 ln）才用等号，
    //  只要有一项是取整后的小数，就改用 \approx
    const relation = terms.every((term) => term.exact) ? '=' : '\\approx';

    const totalWidth = terms.reduce((sum, term) => sum + term.width, 0);
    if (terms.length <= 4 || totalWidth <= 50) {
        return `${lhs} ${relation} ${joinLine(terms, '')}`;
    }

    //  长公式分行：首行 4 项（到 x^3），第二行 2 项（到 x^5），之后每行 3 项
    const lines = [];
    let cursor = 0;
    while (cursor < terms.length) {
        const capacity = lines.length === 0 ? 3 : lines.length === 1 ? 2 : 3;
        lines.push(terms.slice(cursor, cursor + capacity));
        cursor += capacity;
    }

    //  行间 \\ 在 JS 字符串里要写成四个反斜杠
    const rows = lines.map((line, index) => (index === 0
        ? `${lhs} &${relation} ${joinLine(line, '')}`
        : `&\\quad ${joinLine(line, '+ ')}`));

    //  LaTeX 换行：空格 + 两个反斜杠 + 换行（String.raw 避免手写反斜杠转义）
    const rowSeparator = ' ' + String.raw`\\` + '\n';
    return `\\begin{aligned}\n${rows.join(rowSeparator)}\n\\end{aligned}`;
}

//  数字变 GeoGebra 能直接解析的写法（避免科学计数法带来兼容问题）
const geogebraNumber = (value) => {
    const text = value.toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
    return text === '-0' || text === '' ? '0' : text;
}

//  整个泰勒多项式的 GeoGebra 表达式
const polynomialToGeoGebra = (coefficients, a) => {
    const aText = geogebraNumber(a);
    const parts = [];

    coefficients.forEach((coefficient, k) => {
        if (!Number.isFinite(coefficient) || Math.abs(coefficient) < 1e-12) return;

        let factor = '';
        if (k > 0) {
            const base = Math.abs(a) < 1e-12
                ? 'x'
                : a > 0 ? `(x-${aText})` : `(x+${geogebraNumber(-a)})`;
            factor = k === 1 ? base : `${base}^${k}`;
        }

        if (k === 0) {
            parts.push(geogebraNumber(coefficient));
        } else if (Math.abs(Math.abs(coefficient) - 1) < 1e-12) {
            parts.push(`${coefficient < 0 ? '-' : ''}${factor}`);
        } else {
            parts.push(`${geogebraNumber(coefficient)}*${factor}`);
        }
    });

    if (parts.length === 0) return '0';
    return parts
        .map((term, index) => (index === 0 ? term : `${term.startsWith('-') ? '-' : '+'} ${term.replace(/^-/, '')}`))
        .join(' ');
}

/* ============================== 页面状态 ============================== */

const state = {
    key: 'sin(x)',
    a: 0,
    n: 0,
};

let ggb = null;
//  GeoGebra 画板的基准尺寸，窗口变化时据此做等比缩放
let appletBase = null;
//  GeoGebra 角度制时，sin/cos 的参数需要乘上 180/pi
let trigScale = 1;
let frameId = null;
let resizeTimer = null;

const els = {};

function cacheElements() {
    els.aSlider = document.getElementById('a-slider');
    els.nSlider = document.getElementById('n-slider');
    els.aValue = document.getElementById('a-value');
    els.nValue = document.getElementById('n-value');
    els.equation = document.getElementById('equation');
    els.equationNote = document.getElementById('equation-note');
    els.specificEquation = document.getElementById('specific-equation');
    els.tip = document.getElementById('equation-tip');
    els.originalName = document.getElementById('original-func-name');
    els.transformedName = document.getElementById('transformed-func-name');
    els.basePoint = document.getElementById('base-point-name');
    els.resetButton = document.getElementById('reset-btn');
    els.buttons = Array.from(document.querySelectorAll('.func-btn'));
    els.graphHost = document.getElementById('ggb-element');
    els.graphWrapper = document.querySelector('.graph-wrapper');
    els.loading = document.getElementById('graph-loading');
}

function renderMath(element) {
    if (!element || typeof window.renderMathInElement !== 'function') return;
    window.renderMathInElement(element, {
        delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '\\[', right: '\\]', display: true },
            { left: '\\(', right: '\\)', display: false },
        ],
        throwOnError: false,
    });
}

function render() {
    const def = FUNCTIONS[state.key];
    const valid = def.isValidBasePoint(state.a);
    const aText = formatDecimal(state.a);

    els.aValue.textContent = aText;
    els.nValue.textContent = String(state.n);

    //  展开点标红、阶数标绿，与滑块和图上的 A 点颜色呼应
    els.equationNote.innerHTML =
        `在 \\(x=\\textcolor{#d63031}{${aText}}\\) 处的 \\(\\textcolor{green}{${state.n}}\\) 阶泰勒多项式：`;
    renderMath(els.equationNote);

    els.equation.innerHTML = `$$f(x) = ${def.latex}$$`;
    renderMath(els.equation);

    if (valid) {
        const coefficients = taylorCoefficients(def, state.a, state.n);
        const lhs = `P_{\\textcolor{green}{\\mathbf{${state.n}}}}(x)`;
        els.specificEquation.hidden = false;
        els.specificEquation.innerHTML = `$$${polynomialToLatex(coefficients, state.a, lhs)}$$`;
        renderMath(els.specificEquation);

        els.tip.hidden = true;
        els.tip.innerHTML = '';
        els.basePoint.hidden = false;

        //  图例里的展开点写成代入后的表达式，例如 A=(1, sin(1))
        els.basePoint.innerHTML =
            `展开点：&nbsp;\\(A=(${aText},\\, ${def.valueLatex(aText)})\\)`;
        renderMath(els.basePoint);
    } else {
        els.specificEquation.hidden = true;
        els.specificEquation.innerHTML = '';
        els.tip.hidden = false;
        els.tip.innerHTML = def.invalidTip;
        renderMath(els.tip);
        //  非法展开点不会在图上画出 A 点，图例也同步隐藏
        els.basePoint.hidden = true;
    }

    els.originalName.innerHTML = `原始：&nbsp;\\(y = ${def.latex}\\)`;
    els.transformedName.innerHTML = `泰勒多项式拟合：&nbsp;\\(T_{\\textcolor{green}{\\mathbf{${state.n}}}}(x)\\)`;
    renderMath(els.originalName);
    renderMath(els.transformedName);
}

function scheduleUpdate() {
    if (frameId !== null) return;
    frameId = requestAnimationFrame(() => {
        frameId = null;
        render();
        syncGeoGebra();
    });
}

//  每个函数的展开点滑块默认是 [-10, 10]；定义了 aRange 的函数只开放其中的一段
function applyBasePointRange(def) {
    const range = def.aRange || {};
    const min = range.min !== undefined ? range.min : -10;
    const max = range.max !== undefined ? range.max : 10;
    els.aSlider.min = String(min);
    els.aSlider.max = String(max);

    //  切换函数后原来的展开点可能已超出新范围
    if (state.a < min) state.a = min;
    if (state.a > max) state.a = max;
    els.aSlider.value = String(state.a);
}

function selectFunction(key) {
    if (!FUNCTIONS[key]) return;

    state.key = key;
    els.buttons.forEach((button) => {
        button.classList.toggle('active', button.dataset.func === key);
    });

    applyBasePointRange(FUNCTIONS[key]);

    //  切换到 ln、1/x 时，如果当前展开点不合法，自动挪到一个可用位置
    if (!FUNCTIONS[key].isValidBasePoint(state.a)) {
        state.a = 1;
        els.aSlider.value = '1';
    }
    scheduleUpdate();
}

//  只复位展开点与阶数，保留当前选中的基础函数；
//  ln x、1/x 在 0 处没有定义，复位到它们可用的基准展开点
function resetParams() {
    state.a = FUNCTIONS[state.key].isValidBasePoint(0) ? 0 : 1;
    state.n = 0;
    els.aSlider.value = String(state.a);
    els.nSlider.value = '0';
    scheduleUpdate();
}

/* ============================== GeoGebra ============================== */

function measureElement(element) {
    const rect = element.getBoundingClientRect();
    return {
        width: Math.max(Math.round(rect.width), 240),
        height: Math.max(Math.round(rect.height), 240),
    };
}

//  GeoGebra 默认的自动缩放会回写基准尺寸，缩小后再放大就会算错，
//  所以固定基准尺寸，由我们自己按容器等比缩放
function fitApplet() {
    if (!appletBase) return;

    const host = els.graphHost;
    const scaler = host.querySelector('.applet_scaler');
    if (!scaler) return;

    const rect = els.graphWrapper.getBoundingClientRect();
    const scale = Math.min(rect.width / appletBase.width, rect.height / appletBase.height);

    scaler.style.transformOrigin = '0 0';
    scaler.style.transform = `scale(${scale})`;
    host.style.width = `${Math.round(appletBase.width * scale)}px`;
    host.style.height = `${Math.round(appletBase.height * scale)}px`;
}

//  GeoGebra 默认可能用角度制，用 sin(1) 试探一下当前单位
function detectTrigScale(api) {
    api.evalCommand('ggbAngleProbe = sin(1)');
    let value = NaN;
    if (api.exists('ggbAngleProbe')) {
        value = api.getValue('ggbAngleProbe');
        api.deleteObject('ggbAngleProbe');
    }

    if (Number.isFinite(value) && Math.abs(value - Math.sin(1)) < 1e-6) return 1;
    if (Number.isFinite(value) && Math.abs(value - Math.sin(Math.PI / 180)) < 1e-6) {
        return 180 / Math.PI;
    }
    return 1;
}

function applyInitialView(api) {
    const { width, height } = measureElement(els.graphWrapper);
    const halfX = 6;
    const halfY = halfX * height / width;
    api.setCoordSystem(-halfX, halfX, -halfY, halfY);
}

function onAppletReady(api) {
    ggb = api;

    // graphing 应用默认展示左侧代数视图（f、T、A 的列表），这里强制只保留绘图视图
    api.setPerspective('G');

    if (els.loading) {
        els.loading.remove();
        els.loading = null;
    }

    trigScale = detectTrigScale(api);
    api.setAxesVisible(true, true);
    api.setGridVisible(true);
    applyInitialView(api);
    fitApplet();
    syncGeoGebra();
}

function createApplet() {
    if (typeof GGBApplet === 'undefined') {
        if (els.loading) {
            els.loading.textContent = 'GeoGebra 加载失败，请检查网络后刷新页面。';
        }
        return;
    }

    const { width, height } = measureElement(els.graphWrapper);
    appletBase = { width, height };
    const applet = new GGBApplet({
        appName: 'graphing',
        width,
        height,
        language: 'zh_CN',
        perspective: 'G',
        showMenuBar: false,
        showToolBar: false,
        showAlgebraInput: false,
        showZoomButtons: true,
        showResetIcon: false,
        showFullscreenButton: false,
        showStartTooltip: false,
        showSuggestionButtons: false,
        enableRightClick: false,
        enableLabelDrags: false,
        enableShiftDragZoom: true,
        errorDialogsActive: false,
        preventFocus: true,
        disableAutoScale: true,
        appletOnLoad: onAppletReady,
    }, true);
    applet.inject('ggb-element');
}

//  从 getViewProperties 换算出绘图区可见范围（这个版本的 API 没有 getXmin 系列方法）
function getViewport(api) {
    if (typeof api.getViewProperties !== 'function') return null;
    try {
        const view = JSON.parse(api.getViewProperties());
        return {
            xmin: view.xMin,
            xmax: view.xMin + view.width * view.invXscale,
            ymin: view.yMin,
            ymax: view.yMin + view.height * view.invYscale,
        };
    } catch (error) {
        return null;
    }
}

//  展开点跑出视野时（例如 e^x 在 x0 = 3 处已经到 e^3 ≈ 20），
//  保持当前视野大小，把坐标中心平移到 A，避免用户找不到展开点和拟合曲线
function followBasePoint(api) {
    const viewport = getViewport(api);
    if (!viewport) return;

    const { xmin, xmax, ymin, ymax } = viewport;
    const a = state.a;
    const fa = FUNCTIONS[state.key].derivativeAt(0, a);
    //  留出 8% 的边距，A 贴着边缘时也算“看不见”
    const marginX = (xmax - xmin) * 0.08;
    const marginY = (ymax - ymin) * 0.08;

    const insideX = a >= xmin + marginX && a <= xmax - marginX;
    const insideY = fa >= ymin + marginY && fa <= ymax - marginY;
    if (insideX && insideY) return;

    const halfX = (xmax - xmin) / 2;
    const halfY = (ymax - ymin) / 2;
    api.setCoordSystem(a - halfX, a + halfX, fa - halfY, fa + halfY);
}

function syncGeoGebra() {
    if (!ggb) return;

    const def = FUNCTIONS[state.key];
    const valid = def.isValidBasePoint(state.a);

    ggb.setRepaintingActive(false);
    try {
        ggb.evalCommand(`f(x) = ${def.build(trigScale)}`);
        ggb.setColor('f', 49, 130, 206);
        ggb.setLineThickness('f', 5);
        ggb.setLabelVisible('f', false);

        if (!valid) {
            if (ggb.exists('T')) ggb.deleteObject('T');
            if (ggb.exists('A')) ggb.deleteObject('A');
            return;
        }

        const coefficients = taylorCoefficients(def, state.a, state.n);
        ggb.evalCommand(`T(x) = ${polynomialToGeoGebra(coefficients, state.a)}`);
        ggb.setColor('T', 221, 107, 32);
        ggb.setLineThickness('T', 5);
        ggb.setLabelVisible('T', false);

        const aText = geogebraNumber(state.a);
        ggb.evalCommand(`A = (${aText}, f(${aText}))`);
        ggb.setColor('A', 214, 48, 49);
        ggb.setPointSize('A', 5);
        ggb.setLabelStyle('A', 2);
        ggb.setLabelVisible('A', true);
    } finally {
        ggb.setRepaintingActive(true);
    }

    //  展开点不合法时图上没有 A，不做跟随
    if (valid) followBasePoint(ggb);
}

/* ============================== 初始化 ============================== */

function handleResize() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
        resizeTimer = null;
        fitApplet();
    }, 150);
}

function bindEvents() {
    els.aSlider.addEventListener('input', () => {
        state.a = parseFloat(els.aSlider.value);
        scheduleUpdate();
    });

    els.nSlider.addEventListener('input', () => {
        state.n = parseInt(els.nSlider.value, 10);
        scheduleUpdate();
    });

    els.buttons.forEach((button) => {
        button.addEventListener('click', () => selectFunction(button.dataset.func));
    });

    els.resetButton.addEventListener('click', resetParams);
    window.addEventListener('resize', handleResize);
}

document.addEventListener('DOMContentLoaded', () => {
    cacheElements();
    bindEvents();
    applyBasePointRange(FUNCTIONS[state.key]);
    render();
    createApplet();
});
