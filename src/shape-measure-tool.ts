import { MODULE_ID, log } from "./shared";

const CONTROL_NAME = `${MODULE_ID}-control`;
const TOKEN_CONTROL_NAME = "tokens";
const TOOL_RECTANGLE = "rectangle";
const TOOL_CIRCLE = "circle";
const TOOL_CONE = "cone";
const TOOL_MEASURE_DISTANCE = "measure-distance";
const HIGHLIGHT_LAYER = `${MODULE_ID}.shape-measure`;
const PREVIEW_FILL = 0x3b82f6;
const PREVIEW_STROKE = 0x93c5fd;
const HIGHLIGHT_FILL = 0x60a5fa;
const HASH_STROKE = 0xdbeafe;
const HASH_SPACING = 12;
const HASH_ALPHA = 0.5;
const HASH_LINE_WIDTH = 3;
const CIRCLE_COVERAGE_SAMPLES = 24;
const CIRCLE_COVERAGE_THRESHOLD = 0.4;
const CONE_ANGLE = (Math.atan(0.5) * 180 / Math.PI) * 2;
const LONG_PRESS_PATCH_FLAG = `${MODULE_ID}.suppressLongPressPing`;
const PRECISE_TEXT_CLASS = foundry?.canvas?.containers?.PreciseText ?? (globalThis as any).PreciseText ?? PIXI.Text;

type ShapeMeasurement = {
    pointerId: number;
    tool: string;
    origin: { x: number; y: number };
    current: { x: number; y: number };
};

class ShapeMeasureToolController {
    canvasView: any;
    preview: any;
    previewOwned: boolean;
    previewText: any;
    cellOverlay: any;
    hashOverlay: any;
    measurement: ShapeMeasurement | null;
    windowListenersAttached: boolean;

    constructor() {
        this.canvasView = null;
        this.preview = null;
        this.previewOwned = false;
        this.previewText = null;
        this.cellOverlay = null;
        this.hashOverlay = null;
        this.measurement = null;
        this.windowListenersAttached = false;

        this.onGetSceneControlButtons = this.onGetSceneControlButtons.bind(this);
        this.onCanvasReady = this.onCanvasReady.bind(this);
        this.onCanvasTearDown = this.onCanvasTearDown.bind(this);
        this.onPointerDown = this.onPointerDown.bind(this);
        this.onPointerMove = this.onPointerMove.bind(this);
        this.onPointerUp = this.onPointerUp.bind(this);
        this.onPointerCancel = this.onPointerCancel.bind(this);
    }

    initialize() {
        Hooks.on("getSceneControlButtons", this.onGetSceneControlButtons);
        Hooks.on("canvasReady", this.onCanvasReady);
        Hooks.on("canvasTearDown", this.onCanvasTearDown);
        this.attachWindowListeners();

        if (canvas?.ready) {
            this.attachCanvasListener();
        }
    }

    onGetSceneControlButtons(controls) {
        const tokenControl = controls?.[TOKEN_CONTROL_NAME];
        if (!tokenControl?.tools) {
            return;
        }

        const measureTool = Object.values(tokenControl.tools as Record<string, any>).find((tool: any) => {
            const name = `${tool?.name ?? ""}`.toLowerCase();
            const title = `${tool?.title ?? ""}`.toLowerCase();
            return name === TOOL_MEASURE_DISTANCE ||
                name === "ruler" ||
                title === "measure distance" ||
                title.endsWith("measure distance") ||
                title.includes("measure distance");
        });

        const anchorOrder = measureTool?.order ?? tokenControl.tools.select?.order ?? 0;

        tokenControl.tools[TOOL_CIRCLE] = {
            name: TOOL_CIRCLE,
            title: "Circle Measure",
            icon: "fa-regular fa-circle",
            order: anchorOrder + 1,
            interaction: true,
            visible: true,
            button: false
        };

        tokenControl.tools[TOOL_RECTANGLE] = {
            name: TOOL_RECTANGLE,
            title: "Rectangle Measure",
            icon: "fa-regular fa-square",
            order: anchorOrder + 2,
            interaction: true,
            visible: true,
            button: false
        };

        tokenControl.tools[TOOL_CONE] = {
            name: TOOL_CONE,
            title: "Cone Measure",
            icon: "fa-regular fa-play",
            order: anchorOrder + 3,
            interaction: true,
            visible: true,
            button: false
        };
    }

    onCanvasReady() {
        this.attachCanvasListener();
        this.cancelMeasurement();
    }

    onCanvasTearDown() {
        this.cancelMeasurement();
        this.detachCanvasListener();
    }

    attachWindowListeners() {
        if (this.windowListenersAttached) {
            return;
        }

        window.addEventListener("pointermove", this.onPointerMove, true);
        window.addEventListener("pointerup", this.onPointerUp, true);
        window.addEventListener("pointercancel", this.onPointerCancel, true);
        window.addEventListener("blur", this.onPointerCancel, true);
        this.windowListenersAttached = true;
    }

    attachCanvasListener() {
        const nextView = canvas?.app?.view ?? null;

        if (this.canvasView === nextView) {
            return;
        }

        this.detachCanvasListener();
        this.canvasView = nextView;

        if (this.canvasView) {
            this.canvasView.addEventListener("pointerdown", this.onPointerDown, true);
        }
    }

    detachCanvasListener() {
        if (!this.canvasView) {
            return;
        }

        this.canvasView.removeEventListener("pointerdown", this.onPointerDown, true);
        this.canvasView = null;
    }

    onPointerDown(event) {
        if (!this.isToolActive() || event.button !== 0 || !canvas?.ready) {
            return;
        }

        const tool = this.getActiveTool();
        const origin = this.snapOriginForTool(tool, this.getCanvasPointFromClient(event.clientX, event.clientY));
        if (!origin) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();

        this.measurement = {
            pointerId: event.pointerId,
            tool,
            origin,
            current: origin
        };

        this.ensurePreview();
        this.updateMeasurement();
    }

    onPointerMove(event) {
        if (!this.measurement || event.pointerId !== this.measurement.pointerId) {
            return;
        }

        const current = this.getCanvasPointFromClient(event.clientX, event.clientY);
        if (!current) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();

        this.measurement.current = this.snapCurrentForTool(this.measurement.tool, current);
        this.updateMeasurement();
    }

    onPointerUp(event) {
        if (!this.measurement || event.pointerId !== this.measurement.pointerId) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        this.cancelMeasurement();
    }

    onPointerCancel() {
        if (!this.measurement) {
            return;
        }

        this.cancelMeasurement();
    }

    isToolActive() {
        return this.getActiveControlName() === TOKEN_CONTROL_NAME && [TOOL_CIRCLE, TOOL_RECTANGLE, TOOL_CONE].includes(this.getActiveTool());
    }

    getActiveControlName() {
        return ui.controls?.control?.name ?? ui.controls?.activeControl ?? null;
    }

    getActiveTool() {
        return ui.controls?.tool?.name ?? ui.controls?.activeTool ?? TOOL_CIRCLE;
    }

    getCanvasPointFromClient(clientX, clientY) {
        const view = canvas?.app?.view;
        const stage = canvas?.stage;
        const renderer = canvas?.app?.renderer;
        if (!view || !stage) {
            return null;
        }

        const screenPoint = new PIXI.Point();

        if (typeof renderer?.events?.mapPositionToPoint === "function") {
            renderer.events.mapPositionToPoint(screenPoint, clientX, clientY);
        } else if (typeof renderer?.plugins?.interaction?.mapPositionToPoint === "function") {
            renderer.plugins.interaction.mapPositionToPoint(screenPoint, clientX, clientY);
        } else {
            const rect = view.getBoundingClientRect();
            const scaleX = view.width / rect.width;
            const scaleY = view.height / rect.height;
            screenPoint.set((clientX - rect.left) * scaleX, (clientY - rect.top) * scaleY);
        }

        const worldPoint = stage.worldTransform.applyInverse(screenPoint);
        return { x: worldPoint.x, y: worldPoint.y };
    }

    getGridGeometry() {
        return canvas?.grid?.grid ?? canvas?.grid ?? null;
    }

    getGridHighlighter() {
        return canvas?.interface?.grid ?? canvas?.grid ?? null;
    }

    clearGridHighlightLayer(highlighter) {
        if (!highlighter) {
            return;
        }

        if (typeof highlighter.clearHighlightLayer === "function") {
            highlighter.clearHighlightLayer(HIGHLIGHT_LAYER);
            return;
        }

        if (typeof highlighter.clear === "function") {
            highlighter.clear();
        }
    }

    ensureGridHighlightLayer(highlighter) {
        if (!highlighter) {
            return;
        }

        if (typeof highlighter.addHighlightLayer === "function") {
            highlighter.addHighlightLayer(HIGHLIGHT_LAYER);
        }
    }

    highlightGridPosition(highlighter, config) {
        if (!highlighter) {
            return;
        }

        if (typeof highlighter.highlightPosition === "function") {
            highlighter.highlightPosition(HIGHLIGHT_LAYER, config);
            return;
        }

        if (typeof highlighter.highlight === "function") {
            highlighter.highlight(config.x, config.y);
        }
    }

    snapPointToCellCenter(point) {
        if (!point) {
            return null;
        }

        const grid = this.getGridGeometry();
        if (grid?.getCenterPoint) {
            return grid.getCenterPoint(point);
        }

        const size = grid?.size ?? canvas?.dimensions?.size ?? 100;
        return {
            x: Math.floor(point.x / size) * size + (size / 2),
            y: Math.floor(point.y / size) * size + (size / 2)
        };
    }

    snapPointToVertex(point) {
        if (!point) {
            return null;
        }

        const grid = this.getGridGeometry();
        const topLeft = grid?.getTopLeftPoint ? grid.getTopLeftPoint(point) : {
            x: Math.floor(point.x / (grid?.sizeX ?? grid?.size ?? 100)) * (grid?.sizeX ?? grid?.size ?? 100),
            y: Math.floor(point.y / (grid?.sizeY ?? grid?.size ?? 100)) * (grid?.sizeY ?? grid?.size ?? 100)
        };
        const sizeX = grid?.sizeX ?? grid?.size ?? canvas?.dimensions?.size ?? 100;
        const sizeY = grid?.sizeY ?? grid?.size ?? canvas?.dimensions?.size ?? 100;

        return {
            x: topLeft.x + ((point.x - topLeft.x) >= (sizeX / 2) ? sizeX : 0),
            y: topLeft.y + ((point.y - topLeft.y) >= (sizeY / 2) ? sizeY : 0)
        };
    }

    snapOriginForTool(tool, point) {
        if (tool === TOOL_RECTANGLE) {
            return this.snapPointToVertex(point);
        }

        if (tool === TOOL_CONE) {
            return point;
        }

        return this.snapPointToCellCenter(point);
    }

    snapCurrentForTool(tool, point) {
        if (tool === TOOL_RECTANGLE) {
            return this.snapPointToVertex(point);
        }

        if ((tool === TOOL_CIRCLE || tool === TOOL_CONE) && this.measurement?.origin) {
            return this.snapCircleRadius(point, this.measurement.origin);
        }

        return this.snapPointToCellCenter(point);
    }

    snapCircleRadius(point, origin) {
        if (!point || !origin) {
            return null;
        }

        const grid = this.getGridGeometry();
        if (grid?.isGridless) {
            return point;
        }

        const stepPixels = grid?.size ?? canvas?.dimensions?.size ?? 100;
        if (!stepPixels) {
            return point;
        }

        const deltaX = point.x - origin.x;
        const deltaY = point.y - origin.y;
        const distance = Math.hypot(deltaX, deltaY);

        if (distance < 0.0001) {
            return origin;
        }

        const snappedDistance = Math.round(distance / stepPixels) * stepPixels;
        const scale = snappedDistance / distance;

        return {
            x: origin.x + (deltaX * scale),
            y: origin.y + (deltaY * scale)
        };
    }

    ensurePreview() {
        if (this.preview) {
            this.ensurePreviewText();
            return;
        }

        const debugGraphics = canvas?.controls?.debug;
        if (debugGraphics) {
            this.preview = debugGraphics;
            this.previewOwned = false;
            this.ensurePreviewText();
            return;
        }

        this.preview = new PIXI.Graphics();
        this.preview.eventMode = "none";
        this.preview.zIndex = 10_000;
        this.preview.alpha = 1;
        this.preview.renderable = true;
        this.preview.visible = true;
        this.previewOwned = true;

        const previewLayer = canvas?.controls ?? canvas?.stage;
        previewLayer?.addChild(this.preview);
        this.ensurePreviewText();
    }

    ensurePreviewText() {
        if (this.previewText) {
            return;
        }

        const previewLayer = canvas?.controls ?? canvas?.stage;
        if (!previewLayer) {
            return;
        }

        this.previewText = new PRECISE_TEXT_CLASS("", this.getPreviewTextStyle());
        this.previewText.eventMode = "none";
        this.previewText.anchor.set(0.5, 0.5);
        this.previewText.visible = false;
        previewLayer.addChild(this.previewText);
    }

    ensureHashOverlay() {
        if (this.hashOverlay) {
            return;
        }

        const previewLayer = canvas?.controls ?? canvas?.stage;
        if (!previewLayer) {
            return;
        }

        this.hashOverlay = new PIXI.Graphics();
        this.hashOverlay.eventMode = "none";
        this.hashOverlay.zIndex = 9_999;
        this.hashOverlay.visible = true;
        previewLayer.addChild(this.hashOverlay);
    }

    ensureCellOverlay() {
        if (this.cellOverlay) {
            return;
        }

        const previewLayer = canvas?.controls ?? canvas?.stage;
        if (!previewLayer) {
            return;
        }

        this.cellOverlay = new PIXI.Graphics();
        this.cellOverlay.eventMode = "none";
        this.cellOverlay.zIndex = 9_998;
        this.cellOverlay.visible = true;
        previewLayer.addChild(this.cellOverlay);
    }

    getPreviewTextStyle() {
        return new PIXI.TextStyle({
            align: "center",
            dropShadow: true,
            dropShadowAlpha: 0.75,
            dropShadowAngle: Math.PI / 4,
            dropShadowBlur: 2,
            dropShadowDistance: 2,
            fill: ["#ffffff"],
            fontFamily: "Signika, sans-serif",
            fontSize: 24,
            fontWeight: "700",
            stroke: "#0f172a",
            strokeThickness: 4
        });
    }

    updateMeasurement() {
        const polygonPoints = this.getShapePoints();

        this.drawPreview(polygonPoints);
        this.drawPreviewText();
        this.updateGridHighlight(polygonPoints);
    }

    getCircleRadiusPixels() {
        if (!this.measurement || this.measurement.tool !== TOOL_CIRCLE) {
            return 0;
        }

        return Math.max(Math.hypot(
            this.measurement.current.x - this.measurement.origin.x,
            this.measurement.current.y - this.measurement.origin.y
        ), 0);
    }

    getCircleRadiusDistance() {
        const grid = this.getGridGeometry();
        const gridSize = grid?.size ?? canvas?.dimensions?.size ?? 100;
        const gridDistance = grid?.distance ?? canvas?.scene?.grid?.distance ?? 5;

        if (!gridSize || !gridDistance) {
            return 0;
        }

        return (this.getCircleRadiusPixels() / gridSize) * gridDistance;
    }

    getShapePoints() {
        if (!this.measurement) {
            return [];
        }

        const { origin, current, tool } = this.measurement;

        if (tool === TOOL_RECTANGLE) {
            return this.getRectanglePoints(origin, current);
        }

        if (tool === TOOL_CONE) {
            return this.getConePoints(origin, current);
        }

        return this.getCirclePoints(origin, current);
    }

    drawPreviewText() {
        if (!this.previewText) {
            return;
        }

        if (!this.measurement) {
            this.previewText.visible = false;
            this.previewText.text = "";
            return;
        }

        if (this.measurement.tool === TOOL_RECTANGLE) {
            const { width, height } = this.getRectangleDistanceDimensions();
            const left = Math.min(this.measurement.origin.x, this.measurement.current.x);
            const top = Math.min(this.measurement.origin.y, this.measurement.current.y);
            const pixelWidth = Math.abs(this.measurement.current.x - this.measurement.origin.x);
            const label = `${this.formatDistance(width)} x ${this.formatDistance(height)} ${this.getGridUnits()}`;

            this.previewText.text = label;
            this.previewText.position.set(
                left + (pixelWidth / 2),
                top - 22
            );
            this.previewText.visible = true;
            return;
        }

        if (this.measurement.tool === TOOL_CONE) {
            const distance = this.getConeDistance();
            const labelPosition = this.getConeLabelPosition();

            this.previewText.text = `${this.formatDistance(distance)} ${this.getGridUnits()}`;
            this.previewText.position.set(labelPosition.x, labelPosition.y);
            this.previewText.visible = true;
            return;
        }

        const distance = this.getCircleRadiusDistance();
        const label = `${this.formatDistance(distance)} ${this.getGridUnits()}`;
        const radiusPixels = this.getCircleRadiusPixels();

        this.previewText.text = label;
        this.previewText.position.set(
            this.measurement.origin.x,
            this.measurement.origin.y - Math.max(radiusPixels + 18, 28)
        );
        this.previewText.visible = true;
    }

    getRectangleDistanceDimensions() {
        if (!this.measurement || this.measurement.tool !== TOOL_RECTANGLE) {
            return { width: 0, height: 0 };
        }

        const grid = this.getGridGeometry();
        const gridSize = grid?.size ?? canvas?.dimensions?.size ?? 100;
        const gridDistance = grid?.distance ?? canvas?.scene?.grid?.distance ?? 5;

        if (!gridSize || !gridDistance) {
            return { width: 0, height: 0 };
        }

        return {
            width: (Math.abs(this.measurement.current.x - this.measurement.origin.x) / gridSize) * gridDistance,
            height: (Math.abs(this.measurement.current.y - this.measurement.origin.y) / gridSize) * gridDistance
        };
    }

    getConeDistance() {
        if (!this.measurement || this.measurement.tool !== TOOL_CONE) {
            return 0;
        }

        const grid = this.getGridGeometry();
        const gridSize = grid?.size ?? canvas?.dimensions?.size ?? 100;
        const gridDistance = grid?.distance ?? canvas?.scene?.grid?.distance ?? 5;

        if (!gridSize || !gridDistance) {
            return 0;
        }

        return (Math.hypot(
            this.measurement.current.x - this.measurement.origin.x,
            this.measurement.current.y - this.measurement.origin.y
        ) / gridSize) * gridDistance;
    }

    getConeLabelPosition() {
        const points = this.getShapePoints();
        if (!this.measurement || points.length < 2) {
            return this.measurement?.origin ?? { x: 0, y: 0 };
        }

        const origin = this.measurement.origin;
        const edgePoint = points[1];
        const midX = (origin.x + edgePoint.x) / 2;
        const midY = (origin.y + edgePoint.y) / 2;
        const deltaX = edgePoint.x - origin.x;
        const deltaY = edgePoint.y - origin.y;
        const length = Math.hypot(deltaX, deltaY) || 1;

        return {
            x: midX - ((deltaY / length) * 18),
            y: midY + ((deltaX / length) * 18)
        };
    }

    getGridUnits() {
        return this.getGridGeometry()?.units ?? canvas?.scene?.grid?.units ?? "ft";
    }

    formatDistance(distance) {
        if (Number.isInteger(distance)) {
            return `${distance}`;
        }

        return distance.toFixed(1).replace(/\.0$/, "");
    }

    getRectanglePoints(origin, current) {
        const left = Math.min(origin.x, current.x);
        const right = Math.max(origin.x, current.x);
        const top = Math.min(origin.y, current.y);
        const bottom = Math.max(origin.y, current.y);

        return [
            { x: left, y: top },
            { x: right, y: top },
            { x: right, y: bottom },
            { x: left, y: bottom }
        ];
    }

    getCirclePoints(origin, current) {
        const grid = this.getGridGeometry();
        const gridSize = grid?.size ?? canvas?.dimensions?.size ?? 100;
        const radiusPixels = Math.max(Math.hypot(current.x - origin.x, current.y - origin.y), 0);
        const radiusUnits = radiusPixels / gridSize;

        if (grid?.getCircle) {
            return grid.getCircle({ x: origin.x, y: origin.y }, radiusUnits)
                .map(point => ({ x: point.x, y: point.y }));
        }

        return this.getFallbackCircle(origin, radiusPixels);
    }

    getConePoints(origin, current) {
        const grid = this.getGridGeometry();
        const gridSize = grid?.size ?? canvas?.dimensions?.size ?? 100;
        const radiusPixels = Math.max(Math.hypot(current.x - origin.x, current.y - origin.y), 0);
        const radiusUnits = radiusPixels / gridSize;
        const direction = this.getDirectionDegrees(origin, current);

        return this.getFallbackCone(origin, radiusPixels, direction, CONE_ANGLE, radiusUnits);
    }

    getDirectionDegrees(origin, current) {
        return ((Math.atan2(current.y - origin.y, current.x - origin.x) * 180) / Math.PI + 360) % 360;
    }

    getFallbackCone(origin, radiusPixels, directionDegrees, angleDegrees, radiusUnits = null) {
        const points = [{ x: origin.x, y: origin.y }];
        const start = ((directionDegrees - (angleDegrees / 2)) * Math.PI) / 180;
        const end = ((directionDegrees + (angleDegrees / 2)) * Math.PI) / 180;
        const segments = Math.max(24, Math.ceil((radiusUnits ?? 0) * 12));

        for (let index = 0; index <= segments; index += 1) {
            const angle = start + (((end - start) * index) / segments);
            points.push({
                x: origin.x + (Math.cos(angle) * radiusPixels),
                y: origin.y + (Math.sin(angle) * radiusPixels)
            });
        }

        return points;
    }

    getFallbackCircle(center, radiusPixels) {
        const points = [];
        const segments = 48;

        for (let index = 0; index < segments; index += 1) {
            const angle = (Math.PI * 2 * index) / segments;
            points.push({
                x: center.x + (Math.cos(angle) * radiusPixels),
                y: center.y + (Math.sin(angle) * radiusPixels)
            });
        }

        return points;
    }

    drawPreview(points) {
        if (!this.preview) {
            return;
        }

        this.preview.clear();
        if (!this.measurement || !points.length) {
            return;
        }

        const useFill = this.shouldFillPreview();
        this.preview.lineStyle({ width: 3, color: PREVIEW_STROKE, alpha: 1 });
        if (useFill) {
            this.preview.beginFill(PREVIEW_FILL, 0.3);
        }

        if (this.measurement.tool === TOOL_CIRCLE) {
            const radius = Math.max(Math.hypot(
                this.measurement.current.x - this.measurement.origin.x,
                this.measurement.current.y - this.measurement.origin.y
            ), 1);
            this.preview.drawCircle(this.measurement.origin.x, this.measurement.origin.y, radius);
        } else if (this.measurement.tool === TOOL_CONE) {
            this.preview.drawPolygon(points.flatMap(point => [point.x, point.y]));
        } else {
            const left = Math.min(this.measurement.origin.x, this.measurement.current.x);
            const top = Math.min(this.measurement.origin.y, this.measurement.current.y);
            const width = Math.abs(this.measurement.current.x - this.measurement.origin.x);
            const height = Math.abs(this.measurement.current.y - this.measurement.origin.y);
            this.preview.drawRect(left, top, width, height);
        }

        if (useFill) {
            this.preview.endFill();
        }
    }

    shouldFillPreview() {
        const grid = this.getGridGeometry();
        return Boolean(grid?.isGridless);
    }

    updateGridHighlight(points) {
        const grid = this.getGridGeometry();
        this.ensureCellOverlay();
        this.ensureHashOverlay();

        if (this.cellOverlay) {
            this.cellOverlay.clear();
        }

        if (this.hashOverlay) {
            this.hashOverlay.clear();
        }

        if (!grid) {
            return;
        }

        if (grid.isGridless) {
            return;
        }

        if (this.measurement?.tool === TOOL_CIRCLE) {
            this.updateCircleGridHighlight(grid);
            return;
        }

        if (this.measurement?.tool === TOOL_CONE) {
            this.updateConeGridHighlight(points, grid);
            return;
        }

        if (!points.length) {
            return;
        }

        const polygon = new PIXI.Polygon(points.flatMap(point => [point.x, point.y]));
        const bounds = this.getBounds(points);
        const sizeX = grid.sizeX ?? grid.size ?? canvas?.dimensions?.size ?? 100;
        const sizeY = grid.sizeY ?? grid.size ?? canvas?.dimensions?.size ?? 100;

        if (grid.getOffsetRange && grid.getCenterPoint && grid.getTopLeftPoint) {
            const [i0, j0, i1, j1] = grid.getOffsetRange(bounds);

            for (let i = i0; i < i1; i += 1) {
                for (let j = j0; j < j1; j += 1) {
                    const topLeft = grid.getTopLeftPoint({ i, j });
                    if (!this.cellOverlapsPolygon(polygon, points, topLeft.x, topLeft.y, sizeX, sizeY)) {
                        continue;
                    }

                    this.drawHashedCell(topLeft.x, topLeft.y, sizeX, sizeY);
                }
            }

            return;
        }

        const size = grid.size ?? canvas?.dimensions?.size ?? 100;
        for (let x = Math.floor(bounds.x / size) * size; x < bounds.x + bounds.width; x += size) {
            for (let y = Math.floor(bounds.y / size) * size; y < bounds.y + bounds.height; y += size) {
                if (!this.cellOverlapsPolygon(polygon, points, x, y, size, size)) {
                    continue;
                }

                this.drawHashedCell(x, y, size, size);
            }
        }
    }

    updateConeGridHighlight(points, grid) {
        if (!points.length) {
            return;
        }

        const polygon = new PIXI.Polygon(points.flatMap(point => [point.x, point.y]));
        const bounds = this.getBounds(points);
        const sizeX = grid.sizeX ?? grid.size ?? canvas?.dimensions?.size ?? 100;
        const sizeY = grid.sizeY ?? grid.size ?? canvas?.dimensions?.size ?? 100;

        if (grid.getOffsetRange && grid.getTopLeftPoint) {
            const [i0, j0, i1, j1] = grid.getOffsetRange(bounds);

            for (let i = i0; i < i1; i += 1) {
                for (let j = j0; j < j1; j += 1) {
                    const topLeft = grid.getTopLeftPoint({ i, j });
                    if (!this.isPolygonCellCoveredEnough(polygon, topLeft.x, topLeft.y, sizeX, sizeY)) {
                        continue;
                    }

                    this.drawHashedCell(topLeft.x, topLeft.y, sizeX, sizeY);
                }
            }

            return;
        }

        const size = grid.size ?? canvas?.dimensions?.size ?? 100;
        for (let x = Math.floor(bounds.x / size) * size; x < bounds.x + bounds.width; x += size) {
            for (let y = Math.floor(bounds.y / size) * size; y < bounds.y + bounds.height; y += size) {
                if (!this.isPolygonCellCoveredEnough(polygon, x, y, size, size)) {
                    continue;
                }

                this.drawHashedCell(x, y, size, size);
            }
        }
    }

    updateCircleGridHighlight(grid) {
        if (!this.measurement) {
            return;
        }

        const radius = this.getCircleRadiusPixels();
        if (radius <= 0) {
            return;
        }

        const { origin } = this.measurement;
        const sizeX = grid.sizeX ?? grid.size ?? canvas?.dimensions?.size ?? 100;
        const sizeY = grid.sizeY ?? grid.size ?? canvas?.dimensions?.size ?? 100;

        const startX = Math.floor((origin.x - radius) / sizeX) * sizeX;
        const endX = Math.ceil((origin.x + radius) / sizeX) * sizeX;
        const startY = Math.floor((origin.y - radius) / sizeY) * sizeY;
        const endY = Math.ceil((origin.y + radius) / sizeY) * sizeY;

        for (let x = startX; x < endX; x += sizeX) {
            for (let y = startY; y < endY; y += sizeY) {
                if (!this.isCircleCellHalfCovered(x, y, sizeX, sizeY)) {
                    continue;
                }

                this.drawHashedCell(x, y, sizeX, sizeY);
            }
        }
    }

    drawFilledCell(x, y, width, height) {
        if (!this.cellOverlay) {
            return;
        }

        this.cellOverlay.beginFill(HIGHLIGHT_FILL, 0.28);
        this.cellOverlay.drawRect(x, y, width, height);
        this.cellOverlay.endFill();
    }

    isCircleCellHalfCovered(x, y, width, height) {
        if (!this.measurement || this.measurement.tool !== TOOL_CIRCLE) {
            return false;
        }

        const radius = this.getCircleRadiusPixels();
        if (radius <= 0) {
            return false;
        }

        const samplesPerSide = CIRCLE_COVERAGE_SAMPLES;
        const totalSamples = samplesPerSide * samplesPerSide;
        let insideSamples = 0;

        for (let xi = 0; xi < samplesPerSide; xi += 1) {
            for (let yi = 0; yi < samplesPerSide; yi += 1) {
                const sampleX = x + ((xi + 0.5) / samplesPerSide) * width;
                const sampleY = y + ((yi + 0.5) / samplesPerSide) * height;

                if (this.pointInCircle(sampleX, sampleY, this.measurement.origin, radius)) {
                    insideSamples += 1;
                }
            }
        }

        return insideSamples >= (totalSamples * CIRCLE_COVERAGE_THRESHOLD);
    }

    isPolygonCellCoveredEnough(polygon, x, y, width, height) {
        const samplesPerSide = CIRCLE_COVERAGE_SAMPLES;
        const totalSamples = samplesPerSide * samplesPerSide;
        let insideSamples = 0;

        for (let xi = 0; xi < samplesPerSide; xi += 1) {
            for (let yi = 0; yi < samplesPerSide; yi += 1) {
                const sampleX = x + ((xi + 0.5) / samplesPerSide) * width;
                const sampleY = y + ((yi + 0.5) / samplesPerSide) * height;

                if (polygon.contains(sampleX, sampleY)) {
                    insideSamples += 1;
                }
            }
        }

        return insideSamples >= (totalSamples * CIRCLE_COVERAGE_THRESHOLD);
    }

    drawHashedCell(x, y, width, height) {
        if (!this.hashOverlay) {
            return;
        }

        this.hashOverlay.lineStyle({ width: HASH_LINE_WIDTH, color: HASH_STROKE, alpha: HASH_ALPHA });

        for (let offset = -height; offset <= width; offset += HASH_SPACING) {
            const startX = x + Math.max(offset, 0);
            const startY = y + Math.max(-offset, 0);
            const endX = x + Math.min(offset + height, width);
            const endY = y + Math.min(height - Math.max(offset, 0), height);

            this.hashOverlay.moveTo(startX, startY);
            this.hashOverlay.lineTo(endX, endY);
        }
    }

    getBounds(points) {
        const xs = points.map(point => point.x);
        const ys = points.map(point => point.y);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        const maxX = Math.max(...xs);
        const maxY = Math.max(...ys);
        return {
            x: minX,
            y: minY,
            width: maxX - minX,
            height: maxY - minY
        };
    }

    cellOverlapsPolygon(polygon, polygonPoints, x, y, width, height) {
        const cellCorners = [
            { x, y },
            { x: x + width, y },
            { x: x + width, y: y + height },
            { x, y: y + height }
        ];

        const cellCenter = { x: x + (width / 2), y: y + (height / 2) };
        if (polygon.contains(cellCenter.x, cellCenter.y)) {
            return true;
        }

        if (cellCorners.some(corner => polygon.contains(corner.x, corner.y))) {
            return true;
        }

        if (polygonPoints.some(point => this.pointInRect(point.x, point.y, x, y, width, height))) {
            return true;
        }

        const cellEdges = [
            [cellCorners[0], cellCorners[1]],
            [cellCorners[1], cellCorners[2]],
            [cellCorners[2], cellCorners[3]],
            [cellCorners[3], cellCorners[0]]
        ];

        for (let index = 0; index < polygonPoints.length; index += 1) {
            const a = polygonPoints[index];
            const b = polygonPoints[(index + 1) % polygonPoints.length];

            if (cellEdges.some(([c, d]) => this.segmentsIntersect(a, b, c, d))) {
                return true;
            }
        }

        return false;
    }

    pointInRect(px, py, x, y, width, height) {
        return px >= x && px <= (x + width) && py >= y && py <= (y + height);
    }

    pointInCircle(px, py, center, radius) {
        return Math.hypot(px - center.x, py - center.y) <= radius;
    }

    segmentsIntersect(a, b, c, d) {
        const ab = this.orientation(a, b, c);
        const ab2 = this.orientation(a, b, d);
        const cd = this.orientation(c, d, a);
        const cd2 = this.orientation(c, d, b);

        if ((ab === 0 && this.onSegment(a, c, b)) ||
            (ab2 === 0 && this.onSegment(a, d, b)) ||
            (cd === 0 && this.onSegment(c, a, d)) ||
            (cd2 === 0 && this.onSegment(c, b, d))) {
            return true;
        }

        return (ab > 0) !== (ab2 > 0) && (cd > 0) !== (cd2 > 0);
    }

    orientation(a, b, c) {
        const value = ((b.y - a.y) * (c.x - b.x)) - ((b.x - a.x) * (c.y - b.y));
        if (Math.abs(value) < 0.0001) {
            return 0;
        }

        return value > 0 ? 1 : -1;
    }

    onSegment(a, b, c) {
        return b.x <= Math.max(a.x, c.x) &&
            b.x >= Math.min(a.x, c.x) &&
            b.y <= Math.max(a.y, c.y) &&
            b.y >= Math.min(a.y, c.y);
    }

    cancelMeasurement() {
        this.measurement = null;

        if (this.preview) {
            this.preview.clear();
            if (this.previewOwned) {
                this.preview.removeFromParent();
                this.preview.destroy();
            }
            this.preview = null;
            this.previewOwned = false;
        }

        if (this.previewText) {
            this.previewText.removeFromParent();
            this.previewText.destroy();
            this.previewText = null;
        }

        if (this.cellOverlay) {
            this.cellOverlay.clear();
            this.cellOverlay.removeFromParent();
            this.cellOverlay.destroy();
            this.cellOverlay = null;
        }

        if (this.hashOverlay) {
            this.hashOverlay.clear();
            this.hashOverlay.removeFromParent();
            this.hashOverlay.destroy();
            this.hashOverlay = null;
        }
    }
}

const controller = new ShapeMeasureToolController();

function installLongPressSuppression() {
    const ControlsLayerClass = (globalThis as any).ControlsLayer ?? foundry?.canvas?.layers?.ControlsLayer;
    const prototype = ControlsLayerClass?.prototype;

    if (!prototype || prototype[LONG_PRESS_PATCH_FLAG]) {
        return;
    }

    const originalOnLongPress = prototype._onLongPress;
    if (typeof originalOnLongPress !== "function") {
        return;
    }

    prototype._onLongPress = function(event, origin) {
        if (controller.isToolActive()) {
            return false;
        }

        return originalOnLongPress.call(this, event, origin);
    };

    prototype[LONG_PRESS_PATCH_FLAG] = true;
}

export function initShapeMeasureTool() {
    installLongPressSuppression();
    controller.initialize();
    log("Shape measure tool initialized");
}