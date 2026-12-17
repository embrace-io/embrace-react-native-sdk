package io.embrace.rnembracecore

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableType
import com.facebook.react.bridge.WritableMap
import com.facebook.react.bridge.WritableNativeMap
import io.embrace.android.embracesdk.Embrace
import io.embrace.android.embracesdk.otel.java.getJavaOpenTelemetry
import io.opentelemetry.api.common.AttributeKey
import io.opentelemetry.api.common.Attributes
import io.opentelemetry.api.common.AttributesBuilder
import io.opentelemetry.api.trace.Span
import io.opentelemetry.api.trace.SpanContext
import io.opentelemetry.api.trace.SpanKind
import io.opentelemetry.api.trace.StatusCode
import io.opentelemetry.api.trace.TraceFlags
import io.opentelemetry.api.trace.TraceState
import io.opentelemetry.api.trace.Tracer
import io.opentelemetry.api.trace.TracerProvider
import io.opentelemetry.context.Context
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.logging.Logger
import kotlin.math.abs

/**
 * Needed so WritableNativeMap can be swapped out for JavaOnlyMap during testing as the former
 * breaks in a mocked React Native environment
 */
interface WritableMapBuilder {
    fun build(): WritableMap
}

class WritableNativeMapBuilder : WritableMapBuilder {
    override fun build(): WritableMap {
        return WritableNativeMap()
    }
}

private const val LINK_ATTRIBUTES_KEY = "attributes"
private const val LINK_SPAN_CONTEXT_KEY = "context"
private const val SPAN_CONTEXT_TRACE_ID_KEY = "traceId"
private const val SPAN_CONTEXT_SPAN_ID_KEY = "spanId"
private const val SPAN_STATUS_CODE_KEY = "code"
private const val SPAN_STATUS_MESSAGE_KEY = "message"

// Should not get hit under normal circumstances, add as a guard against misinstrumentation
private const val MAX_STORED_SPANS = 10000

// The same bound the iOS module applies: the largest epoch-milliseconds value the Apple SDK can convert to
// nanoseconds. Android doesn't crash on larger values (they're clamped to Long.MAX_VALUE), but they still
// produce nonsense timestamps
private const val MAX_TIME_MS = 9_223_372_036_000.0

// Both clocks read whole milliseconds, so with no clock change between them their difference still reads -1, 0
// or +1 ms. An offset below 2 ms is that rounding noise, not a clock change
private const val MIN_CLOCK_OFFSET_MS = 2L

class EmbraceTracerProviderModuleImpl(
    private val writableMapBuilder: WritableMapBuilder = WritableNativeMapBuilder(),
    private var tracerProvider: TracerProvider? = null,
    private val sdkClockMs: () -> Long = { Embrace.getSdkCurrentTimeMs() },
    private val wallClockMs: () -> Long = { System.currentTimeMillis() }
) {
    companion object {
        const val NAME = "EmbraceTracerProvider"
    }

    private val log = Logger.getLogger("[Embrace]")
    private val tracers = ConcurrentHashMap<String, Tracer>()
    private val activeSpans = ConcurrentHashMap<String, Span>()
    private val completedSpans = ConcurrentHashMap<String, Span>()

    /**
     * Various deserializer helpers to go to and from the bridge Readable/Writable Array/Maps to
     * actual OTEL API objects
     */

    private fun putArrayAttribute(builder: AttributesBuilder, key: String, array: ReadableArray) {
        if (array.size() == 0) {
            builder.put(AttributeKey.stringArrayKey(key), emptyList())
            return
        }

        val indices = 0 until array.size()
        val elementType = indices.map { array.getType(it) }.distinct().singleOrNull()
        when (elementType) {
            ReadableType.Boolean -> builder.put(AttributeKey.booleanArrayKey(key), indices.map { array.getBoolean(it) })
            ReadableType.Number -> builder.put(AttributeKey.doubleArrayKey(key), indices.map { array.getDouble(it) })
            ReadableType.String -> builder.put(AttributeKey.stringArrayKey(key), indices.mapNotNull { array.getString(it) })
            else -> log.warning("invalid attribute value for key: $key")
        }
    }

    private fun attributesFromReadableMap(map: ReadableMap): Attributes {
        val it = map.keySetIterator()
        val builder = Attributes.builder()

        while (it.hasNextKey()) {
            val key = it.nextKey()
            val type = map.getType(key)

            when (type) {
                ReadableType.Boolean -> builder.put(key, map.getBoolean(key))
                ReadableType.Number -> builder.put(key, map.getDouble(key))
                ReadableType.String -> builder.put(key, map.getString(key) ?: "")
                ReadableType.Array -> map.getArray(key)?.let { array -> putArrayAttribute(builder, key, array) }
                else -> {
                    log.warning("invalid attribute value for key: $key")
                }
            }
        }

        return builder.build()
    }

    private fun spanContextFromReadableMap(map: ReadableMap): SpanContext {
        val traceId = map.getString(SPAN_CONTEXT_TRACE_ID_KEY) ?: ""
        val spanId = map.getString(SPAN_CONTEXT_SPAN_ID_KEY) ?: ""

        val spanContext = SpanContext.create(
            traceId,
            spanId,
            TraceFlags.getDefault(),
            TraceState.getDefault()
        )

        return spanContext
    }

    private fun spanContextToWritableMap(spanContext: SpanContext?): WritableMap {
        val map = this.writableMapBuilder.build()

        map.putString(SPAN_CONTEXT_TRACE_ID_KEY, spanContext?.traceId ?: "")
        map.putString(SPAN_CONTEXT_SPAN_ID_KEY, spanContext?.spanId ?: "")

        return map
    }

    private fun getTracerKey(name: String, version: String, schemaUrl: String): String {
        return "$name $version $schemaUrl"
    }

    /**
     * Returns the time as whole epoch milliseconds in the SDK's clock, or null for 0 (no time
     * given) and for any value that is not a sane timestamp, so callers fall back to the current
     * time either way
     */
    private fun validTimeMs(time: Double): Long? {
        val ms = if (time.isFinite() && time <= MAX_TIME_MS) time.toLong() else 0L
        // A time near either end of the range can leave it once corrected, so it's checked again
        val sdkMs = if (ms > 0L) toSdkClock(ms) else 0L
        if (sdkMs <= 0L || sdkMs > MAX_TIME_MS) {
            if (time != 0.0) {
                log.warning("invalid time $time, using the current time")
            }
            return null
        }
        return sdkMs
    }

    /**
     * Shifts a JS wall-clock time into the SDK's clock, which anchors to the wall clock once per
     * process and ignores later changes. Both clocks advance together, so the offset read on
     * arrival still applies after bridge delay unless the wall clock stepped in between
     */
    private fun toSdkClock(timeMs: Long): Long {
        val offset = sdkClockMs() - wallClockMs()
        return if (abs(offset) >= MIN_CLOCK_OFFSET_MS) timeMs + offset else timeMs
    }

    private fun getSpan(spanBridgeId: String): Span? {
        val span = activeSpans[spanBridgeId] ?: completedSpans[spanBridgeId]
        if (span == null) {
            log.warning("could not retrieve span with bridge id: $spanBridgeId")
        }
        return span
    }

    /**
     * Methods to allow the JS side to conform to @opentelemetry-js/api
     */

    fun setupTracer(name: String, version: String, schemaUrl: String) {
        if (tracerProvider == null) {
            if (!Embrace.isStarted) {
                log.warning("cannot access tracer provider, Embrace SDK has not been started")
                return
            }

            tracerProvider = Embrace.getJavaOpenTelemetry().tracerProvider
        }

        val id = getTracerKey(name, version, schemaUrl)

        if (tracers.containsKey(id)) {
            // tracer is already setup
            return
        }

        val builder = tracerProvider?.tracerBuilder(name)

        if (version != "") {
            builder?.setInstrumentationVersion(version)
        }

        if (schemaUrl != "") {
            builder?.setSchemaUrl(schemaUrl)
        }

        val tracer = builder?.build()

        if (tracer != null) {
            tracers[id] = tracer
        }
    }

    @Suppress("LongParameterList")
    fun startSpan(
        tracerName: String,
        tracerVersion: String,
        tracerSchemaUrl: String,
        spanBridgeId: String,
        name: String,
        kind: String,
        time: Double,
        attributes: ReadableMap,
        links: ReadableArray,
        parentId: String,
        promise: Promise
    ) {
        val tracer = tracers[getTracerKey(tracerName, tracerVersion, tracerSchemaUrl)]

        if (tracer == null) {
            promise.reject("START_SPAN", "tracer not found")
            return
        }

        val spanBuilder = tracer.spanBuilder(name)

        // Set kind
        if (kind.isNotEmpty()) {
            try {
                spanBuilder.setSpanKind(SpanKind.valueOf(kind))
            } catch (e: IllegalArgumentException) {
                log.warning("invalid kind for startSpan: $kind")
            }
        }

        // Set time
        validTimeMs(time)?.let { spanBuilder.setStartTimestamp(it, TimeUnit.MILLISECONDS) }

        // Set attributes
        spanBuilder.setAllAttributes(attributesFromReadableMap(attributes))

        // Set links
        for (i in 0..links.size() - 1) {
            val link = links.getMap(i)
            val linkSpanContext = link?.getMap(LINK_SPAN_CONTEXT_KEY) ?: continue
            val linkAttributes = link?.getMap(LINK_ATTRIBUTES_KEY)

            if (linkAttributes == null) {
                val spanContext = spanContextFromReadableMap(linkSpanContext)
                spanBuilder.addLink(spanContext)
            } else {
                spanBuilder.addLink(spanContextFromReadableMap(linkSpanContext), attributesFromReadableMap(linkAttributes))
            }
        }

        // Set parent
        if (parentId.isEmpty()) {
            spanBuilder.setNoParent()
        } else {
            val parent = getSpan(parentId)
            if (parent != null) {
                spanBuilder.setParent(parent.storeInContext(Context.root()))
            }
        }

        if (activeSpans.size > MAX_STORED_SPANS) {
            val msg = "too many active spans being tracked, ignoring"
            log.warning(msg)
            promise.reject("START_SPAN", msg)
        } else {
            val span = spanBuilder.startSpan()
            activeSpans[spanBridgeId] = span
            promise.resolve(spanContextToWritableMap(span.spanContext))
        }
    }

    fun setAttributes(spanBridgeId: String, attributes: ReadableMap) {
        val span = getSpan(spanBridgeId) ?: return
        span.setAllAttributes(attributesFromReadableMap(attributes))
    }

    fun addEvent(spanBridgeId: String, eventName: String, attributes: ReadableMap, time: Double) {
        val span = getSpan(spanBridgeId) ?: return

        val timeMs = validTimeMs(time)
        if (timeMs != null) {
            span.addEvent(eventName, attributesFromReadableMap(attributes), timeMs, TimeUnit.MILLISECONDS)
        } else {
            span.addEvent(eventName, attributesFromReadableMap(attributes))
        }
    }

    fun addLinks(spanBridgeId: String, links: ReadableArray) {
        val span = getSpan(spanBridgeId) ?: return
        for (i in 0..links.size() - 1) {
            val link = links.getMap(i)
            val linkSpanContext = link?.getMap(LINK_SPAN_CONTEXT_KEY) ?: continue
            val linkAttributes = link?.getMap(LINK_ATTRIBUTES_KEY)

            if (linkAttributes == null) {
                span.addLink(spanContextFromReadableMap(linkSpanContext))
            } else {
                span.addLink(spanContextFromReadableMap(linkSpanContext), attributesFromReadableMap(linkAttributes))
            }
        }
    }

    fun setStatus(spanBridgeId: String, status: ReadableMap) {
        val span = getSpan(spanBridgeId) ?: return
        val statusCode = status.getString(SPAN_STATUS_CODE_KEY) ?: return
        val message = status.getString(SPAN_STATUS_MESSAGE_KEY) ?: ""

        try {
            if (message.isEmpty()) {
                span.setStatus(StatusCode.valueOf(statusCode))
            } else {
                span.setStatus(StatusCode.valueOf(statusCode), message)
            }
        } catch (e: IllegalArgumentException) {
            log.warning("invalid statusCode for setStatus: $statusCode")
        }
    }

    fun updateName(spanBridgeId: String, name: String) {
        val span = getSpan(spanBridgeId) ?: return
        span.updateName(name)
    }

    fun endSpan(spanBridgeId: String, endTime: Double) {
        val span = getSpan(spanBridgeId) ?: return

        val endTimeMs = validTimeMs(endTime)
        if (endTimeMs != null) {
            span.end(endTimeMs, TimeUnit.MILLISECONDS)
        } else {
            span.end()
        }

        activeSpans.remove(spanBridgeId)
        if (completedSpans.size > MAX_STORED_SPANS) {
            log.warning("too many completed spans being tracked, ignoring")
        } else {
            completedSpans[spanBridgeId] = span
        }
    }

    fun clearCompletedSpans() {
        completedSpans.clear()
    }
}
