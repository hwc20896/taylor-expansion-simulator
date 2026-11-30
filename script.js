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

//  tan、arcsin、sigmoid 的高阶导数都通过多项式递推得到，
//  这里用系数数组表示多项式（下标即次数）
const polyDerive = (coeffs) => coeffs.slice(1).map((coefficient, index) => coefficient * (index + 1));

const polyMultiply = (left, right) => {
    const product = new Array(left.length + right.length - 1).fill(0);
    left.forEach((leftCoefficient, i) => right.forEach((rightCoefficient, j) => {
        product[i + j] += leftCoefficient * rightCoefficient;
    }));
    return product;
};

const polyAdd = (left, right) => {
    const length = Math.max(left.length, right.length);
    const sum = new Array(length).fill(0);
    for (let i = 0; i < length; i++) sum[i] = (left[i] || 0) + (right[i] || 0);
    return sum;
};

const polyScale = (coeffs, factor) => coeffs.map((coefficient) => coefficient * factor);

//  Horner 求值
const polyEval = (coeffs, x) => coeffs.reduceRight((value, coefficient) => value * x + coefficient, 0);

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
    'sqrt(x)': {
        latex: '\\sqrt{x}',
        build: () => 'sqrt(x)',
        //  \left. \frac{d^n}{dx^n} x^{1/2} \right|_{x=a}
        //      = \frac{1}{2}\left(\frac{1}{2} - 1\right) \cdots \left(\frac{1}{2} - n + 1\right) a^{1/2 - n}
        derivativeAt: (k, a) => {
            let value = Math.pow(a, 0.5 - k);
            for (let j = 0; j < k; j++) value *= 0.5 - j;
            return value;
        },
        valueLatex: (aText) => `\\sqrt{${aText}}`,
        //  x = 0 处只有单侧导数，n ≥ 1 的系数会发散，所以展开点必须严格大于 0
        isValidBasePoint: (a) => a > 0,
        invalidTip: '\\(a\\) 必须大于 0，\\(\\sqrt{x}\\) 才能在 \\(x = a\\) 处展开（\\(x = 0\\) 处只有单侧导数）。',
        aRange: { min: 0, max: 10 },
    },

    //  HARD
    'tan(x)': {
        latex: '\\tan x',
        build: (u) => `tan(x*${u})`,
        //  tan 的 n 阶导数可以写成关于 t = tan x 的多项式：
        //  P_0 = t，P_{n+1} = P_n'(t)\left(1 + t^2\right)
        derivativeAt: (k, a) => {
            let poly = [0, 1];
            for (let order = 0; order < k; order++) {
                poly = polyMultiply(polyDerive(poly), [1, 0, 1]);
            }
            return polyEval(poly, Math.tan(a));
        },
        valueLatex: (aText) => `\\tan(${aText})`,
        //  滑块步长 0.1 不会正好落在 \frac{\pi}{2} + k\pi 的奇点上
        isValidBasePoint: () => true,
    },
    'arcsin(x)': {
        latex: '\\arcsin x',
        //  角度制下 arcsin 返回的是度数，除以换算系数还原成弧度值
        build: (u) => `arcsin(x)/${u}`,
        //  f^{(n)} = q_n(a)\left(1 - a^2\right)^{-(n - 1/2)}，其中 q_1 = 1，
        //  q_{n+1} = \left(1 - x^2\right) q_n' + (2n - 1) x q_n
        derivativeAt: (k, a) => {
            if (k === 0) return Math.asin(a);
            let poly = [1];
            for (let order = 1; order < k; order++) {
                poly = polyAdd(
                    polyMultiply([1, 0, -1], polyDerive(poly)),
                    polyScale(polyMultiply([0, 1], poly), 2 * order - 1),
                );
            }
            return polyEval(poly, a) * Math.pow(1 - a * a, -(k - 0.5));
        },
        valueLatex: (aText) => `\\arcsin(${aText})`,
        //  a = ±1 处 arcsin 的导数为无穷大，只能在 (-1, 1) 内展开
        isValidBasePoint: (a) => Math.abs(a) < 1,
        invalidTip: '\\(a\\) 必须在 \\((-1, 1)\\) 内，\\(\\arcsin x\\) 才能在 \\(x = a\\) 处展开。',
        aRange: { min: -1, max: 1 },
    },
    'sigmoid(x)': {
        latex: '\\frac{1}{1 + e^{-x}}',
        build: () => '1 / (1 + exp(-x))',
        //  σ 的 n 阶导数可以写成关于 s = σ(x) 的多项式：
        //  P_1 = s(1 - s)，P_{n+1} = P_n'(s) \cdot s(1 - s)
        derivativeAt: (k, a) => {
            const s = 1 / (1 + Math.exp(-a));
            if (k === 0) return s;
            let poly = [0, 1, -1];
            for (let order = 1; order < k; order++) {
                poly = polyMultiply(polyDerive(poly), [0, 1, -1]);
            }
            return polyEval(poly, s);
        },
        //  aText 带负号时 e^{-a} 会出现两个负号，这里统一写成 e^{|a|}
        valueLatex: (aText) => {
            if (Number(aText) === 0) return '\\frac{1}{2}';
            const exponent = aText.startsWith('-') ? aText.slice(1) : `-${aText}`;
            return `\\frac{1}{1 + e^{${exponent}}}`;
        },
        isValidBasePoint: () => true,
    },
};

//  f(x) 在 x = a 处的 n 阶泰勒多项式：每项同时保留导数 f^{(k)}(a)
//  与系数 c_k = f^{(k)}(a) / k!，页面按 f^{(k)}(x_0) / k! 的原始形式展示
const taylorTerms = (def, a, n) => {
    const terms = [];
    for (let k = 0; k <= n; k++) {
        const derivative = def.derivativeAt(k, a);
        terms.push({ derivative, coefficient: derivative / FACTORIAL[k] });
    }
    return terms;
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

    //  1/2、1/4、1/8 这类倒数形式的分数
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

const polynomialToLatex = (series, a, lhs = null) => {
    const terms = [];

    series.forEach(({ derivative, coefficient }, k) => {
        if (!Number.isFinite(coefficient) || Math.abs(coefficient) < 1e-12) return;

        let latex;
        let exact;
        if (k >= 2) {
            //  系数按 f^{(k)}(x_0) / k! 展开：分子是导数原值，分母保留阶乘
            const numerator = numberToLatex(Math.abs(derivative));
            latex = `\\frac{${numerator.latex}}{${k}!}`;
            exact = numerator.exact;
        } else {
            ({ latex, exact } = coefficientToLatex(Math.abs(coefficient), k));
        }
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
    if (totalWidth <= 50) {
        return `${lhs} ${relation} ${joinLine(terms, '')}`;
    }

    //  长公式分行：首行 3 项，第二行 2 项，之后每行 3 项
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
const polynomialToGeoGebra = (series, a) => {
    const aText = geogebraNumber(a);
    const parts = [];

    series.forEach(({ coefficient }, k) => {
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
    els.overlay = document.getElementById('graph-overlay');
    els.errorSegment = document.getElementById('error-segment');
    els.errorDotFunction = document.getElementById('error-dot-function');
    els.errorDotPolynomial = document.getElementById('error-dot-polynomial');
    els.readout = document.getElementById('graph-readout');
    els.readoutX = document.getElementById('readout-x');
    els.readoutDegree = document.getElementById('readout-degree');
    els.readoutRelation = document.getElementById('readout-relation');
    els.readoutError = document.getElementById('readout-error');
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
        const series = taylorTerms(def, state.a, state.n);
        const lhs = `P_{\\textcolor{green}{\\mathbf{${state.n}}}}(x)`;
        els.specificEquation.hidden = false;
        els.specificEquation.innerHTML = `$$${polynomialToLatex(series, state.a, lhs)}$$`;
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
        updateReadout();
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

    //  切换后如果当前展开点不合法，自动挪到一个可用位置：优先 0，
    //  ln x、1/x、sqrt x 在 0 处不可用，统一退到 1
    if (!FUNCTIONS[key].isValidBasePoint(state.a)) {
        state.a = FUNCTIONS[key].isValidBasePoint(0) ? 0 : 1;
        els.aSlider.value = String(state.a);
    }
    scheduleUpdate();
}

//  只复位展开点与阶数，保留当前选中的基础函数；
//  ln x、1/x 在 0 处没有定义、sqrt x 在 0 处导数发散，复位到它们可用的基准展开点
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
    updateReadout();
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

        const series = taylorTerms(def, state.a, state.n);
        ggb.evalCommand(`T(x) = ${polynomialToGeoGebra(series, state.a)}`);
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

/* ============================== 鼠标误差读数 ============================== */

//  读数卡片与误差线段都跟随光标：先用 getViewProperties 把屏幕坐标换算成
//  数学坐标，再计算该处的 f(x) 与 P_n(x)，误差取 |f(x) - P_n(x)|
let pointerPosition = null;
let pointerFrameId = null;

//  鼠标 x 保留三位小数；误差用 4 位有效数字，过大或过小时改用科学计数法
const formatReadoutX = (value) => {
    const text = value.toFixed(3);
    return text === '-0.000' ? '0.000' : text;
};

const errorToHtml = (value) => {
    if (!Number.isFinite(value)) return '—';
    if (value === 0) return '0';

    if (value >= 1e6 || value < 1e-4) {
        let exponent = Math.floor(Math.log10(value));
        let mantissa = Number((value / Math.pow(10, exponent)).toPrecision(4));
        //  四舍五入可能把 9.999 进位成 10，需要顺带修正指数
        if (mantissa >= 10) {
            mantissa /= 10;
            exponent += 1;
        }
        return `${mantissa}×10<sup>${exponent}</sup>`;
    }

    return Number(value.toPrecision(4)).toString();
};

function hideReadout() {
    if (els.overlay) els.overlay.classList.add('is-hidden');
    if (els.readout) els.readout.classList.add('is-hidden');
}

function updateReadout() {
    if (!ggb || !pointerPosition || !els.overlay || !els.readout) {
        hideReadout();
        return;
    }

    const def = FUNCTIONS[state.key];
    if (!def.isValidBasePoint(state.a)) {
        hideReadout();
        return;
    }

    const viewport = getViewport(ggb);
    const hostRect = els.graphHost.getBoundingClientRect();
    if (!viewport || hostRect.width === 0 || hostRect.height === 0) {
        hideReadout();
        return;
    }

    const { clientX, clientY } = pointerPosition;
    //  等比缩放会在画板四周留白，指针在留白上时不读数
    if (clientX < hostRect.left || clientX > hostRect.right
        || clientY < hostRect.top || clientY > hostRect.bottom) {
        hideReadout();
        return;
    }

    const wrapperRect = els.graphWrapper.getBoundingClientRect();
    const xSpan = viewport.xmax - viewport.xmin;
    const ySpan = viewport.ymax - viewport.ymin;
    const x = viewport.xmin + (clientX - hostRect.left) / hostRect.width * xSpan;
    const toScreenX = (mathX) => hostRect.left - wrapperRect.left
        + (mathX - viewport.xmin) / xSpan * hostRect.width;
    const toScreenY = (mathY) => hostRect.top - wrapperRect.top
        + (viewport.ymax - mathY) / ySpan * hostRect.height;

    const series = taylorTerms(def, state.a, state.n);
    const fx = def.derivativeAt(0, x);
    //  多项式以 (x - x_0) 为变量，代入时要先把光标位置平移到展开点
    const px = polyEval(series.map(({ coefficient }) => coefficient), x - state.a);
    let error = Math.abs(fx - px);
    //  P_n 在展开点处与 f 严格相等，避免把浮点误差显示成 1e-16
    if (Math.abs(x - state.a) < 1e-9) error = 0;

    const screenX = toScreenX(x);
    if (Number.isFinite(fx) && Number.isFinite(px)) {
        const yFunction = toScreenY(fx);
        const yPolynomial = toScreenY(px);
        const segment = els.errorSegment;
        segment.setAttribute('x1', String(screenX));
        segment.setAttribute('x2', String(screenX));
        segment.setAttribute('y1', String(yFunction));
        segment.setAttribute('y2', String(yPolynomial));
        els.errorDotFunction.setAttribute('cx', String(screenX));
        els.errorDotFunction.setAttribute('cy', String(yFunction));
        els.errorDotPolynomial.setAttribute('cx', String(screenX));
        els.errorDotPolynomial.setAttribute('cy', String(yPolynomial));
        els.overlay.classList.remove('is-hidden');
    } else {
        error = NaN;
        els.overlay.classList.add('is-hidden');
    }

    els.readoutDegree.textContent = String(state.n);
    els.readoutX.textContent = formatReadoutX(x);
    els.readoutRelation.textContent = Number.isFinite(error) ? (error === 0 ? '=' : '≈') : '';
    els.readoutError.innerHTML = errorToHtml(error);
    els.readout.classList.remove('is-hidden');

    //  卡片默认放在光标右下方，贴近边缘时翻到另一侧
    const pointerX = clientX - wrapperRect.left;
    const pointerY = clientY - wrapperRect.top;
    const offset = 16;
    const width = els.readout.offsetWidth;
    const height = els.readout.offsetHeight;
    let left = pointerX + offset;
    let top = pointerY + offset;
    if (left + width > wrapperRect.width - 8) left = pointerX - width - offset;
    if (top + height > wrapperRect.height - 8) top = pointerY - height - offset;
    els.readout.style.left = `${Math.max(8, left)}px`;
    els.readout.style.top = `${Math.max(8, top)}px`;
}

function bindGraphReadout() {
    const wrapper = els.graphWrapper;

    //  捕获阶段监听，避免 GeoGebra 内部的事件处理影响读数
    wrapper.addEventListener('pointermove', (event) => {
        pointerPosition = { clientX: event.clientX, clientY: event.clientY };
        if (pointerFrameId !== null) return;
        pointerFrameId = requestAnimationFrame(() => {
            pointerFrameId = null;
            updateReadout();
        });
    }, true);

    wrapper.addEventListener('pointerleave', () => {
        pointerPosition = null;
        hideReadout();
    });

    //  滚轮缩放会改变坐标映射，先隐藏，等下一次移动重新计算
    wrapper.addEventListener('wheel', hideReadout, { passive: true });
}

/* ============================== 初始化 ============================== */

function handleResize() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
        resizeTimer = null;
        fitApplet();
        //  画板缩放后屏幕坐标映射变了，指针没动也要重算读数
        updateReadout();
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
    bindGraphReadout();
}

document.addEventListener('DOMContentLoaded', () => {
    cacheElements();
    bindEvents();
    applyBasePointRange(FUNCTIONS[state.key]);
    render();
    createApplet();
});
