package io.embrace.rnembracecoretest

import android.os.Looper
import com.facebook.react.bridge.JavaOnlyArray
import com.facebook.react.bridge.JavaOnlyMap
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import io.embrace.android.embracesdk.Embrace
import io.embrace.android.embracesdk.otel.java.addJavaSpanProcessor
import io.embrace.android.embracesdk.otel.java.getJavaOpenTelemetry
import io.embrace.rnembracecore.EmbraceTracerProviderModuleImpl
import io.embrace.rnembracecore.WritableMapBuilder
import io.mockk.every
import io.mockk.mockkObject
import io.mockk.unmockkObject
import io.opentelemetry.api.common.AttributeKey
import io.opentelemetry.api.trace.SpanId
import io.opentelemetry.api.trace.SpanKind
import io.opentelemetry.api.trace.StatusCode
import io.opentelemetry.api.trace.TraceId
import io.opentelemetry.api.trace.TracerProvider
import io.opentelemetry.context.Context
import io.opentelemetry.sdk.trace.ReadWriteSpan
import io.opentelemetry.sdk.trace.ReadableSpan
import io.opentelemetry.sdk.trace.SdkTracerProvider
import io.opentelemetry.sdk.trace.SpanProcessor
import io.opentelemetry.sdk.trace.data.SpanData
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.kotlin.argumentCaptor
import org.mockito.kotlin.clearInvocations
import org.mockito.kotlin.mock
import org.mockito.kotlin.times
import org.mockito.kotlin.verify
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.util.concurrent.CopyOnWriteArrayList

class JavaOnlyMapMapBuilder : WritableMapBuilder {
    override fun build(): WritableMap {
        return JavaOnlyMap()
    }
}

private class TestJavaSpanProcessor : SpanProcessor {
    val spans = CopyOnWriteArrayList<SpanData>()

    override fun onStart(parentContext: Context, span: ReadWriteSpan) {}
    override fun isStartRequired() = false
    override fun onEnd(span: ReadableSpan) {
        if (span.getAttribute(AttributeKey.stringKey("emb.private")) == null) {
            spans.add(span.toSpanData())
        }
    }
    override fun isEndRequired() = true
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class EmbraceTracerProviderModuleTest {
    companion object {
        private lateinit var tracerProviderModule: EmbraceTracerProviderModuleImpl
        private val spanProcessor = TestJavaSpanProcessor()
        private val promise: Promise = mock()
        private var extraAttributes: List<String> = listOf()
        private var sdkStarted = false
        private const val WALL_CLOCK_MS = 1_700_000_000_000L

        @JvmStatic
        fun moduleWithClockOffset(offsetMs: Long): EmbraceTracerProviderModuleImpl {
            val module = EmbraceTracerProviderModuleImpl(
                JavaOnlyMapMapBuilder(),
                sdkClockMs = { WALL_CLOCK_MS + offsetMs },
                wallClockMs = { WALL_CLOCK_MS }
            )
            module.setupTracer("test", "v1", "")
            return module
        }

        @JvmStatic
        fun setupOTELTracerProvider(processor: SpanProcessor): TracerProvider {
            extraAttributes = listOf()

            return SdkTracerProvider.builder()
                .addSpanProcessor(processor)
                .build()
        }
    }

    @Before
    fun setUp() {
        if (!sdkStarted) {
            // Sometimes useful to test against the OTEL Tracer Provider to compare differences
            // val provider = setupOTELTracerProvider(spanProcessor)
            // tracerProviderModule = EmbraceTracerProviderModuleImpl(JavaOnlyMapMapBuilder(), provider)

            Embrace.addJavaSpanProcessor(spanProcessor)
            Embrace.start(RuntimeEnvironment.getApplication())
            shadowOf(Looper.getMainLooper()).idle()
            assertTrue(Embrace.isStarted)

            // Under Robolectric the real SDK clock drifts apart from the wall clock as the test runs, so the
            // shared module is pinned to a zero offset and the clock correction is tested on its own modules below
            tracerProviderModule = moduleWithClockOffset(0L)

            extraAttributes = listOf("emb.process_identifier", "emb.type", "emb.user_session_id", "emb.session_part_id")
            sdkStarted = true
        }
        spanProcessor.spans.clear()
        clearInvocations(promise)
    }

    @Test
    fun basicProviderExport() {
        val provider = Embrace.getJavaOpenTelemetry().tracerProvider
        val tracer = provider.get("basic-provider-export")
        val spanBuilder = tracer.spanBuilder("my-span")
        val span = spanBuilder.startSpan()
        span.end()

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]
        assertEquals("my-span", span1.name)
        assertTrue(span1.hasEnded())
    }

    @Test
    fun startSpanSimple() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "my-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.endSpan("span_0", 0.0)

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]
        assertEquals("my-span", span1.name)
        assertTrue(span1.hasEnded())

        argumentCaptor<WritableMap>().apply {
            verify(promise, times(1)).resolve(capture())
            assertEquals(1, allValues.size)
            assertNotEquals(allValues[0].getString("spanId"), SpanId.getInvalid())
            assertNotEquals(allValues[0].getString("traceId"), TraceId.getInvalid())
        }
    }

    @Test
    fun startSpanWithOptions() {
        val attributes = JavaOnlyMap.of(
            "my-attr1", "some-string",
            "my-attr2", true,
            "my-attr3", 344,
            "my-attr4", JavaOnlyArray.of("str1", "str2"),
            "my-attr5", JavaOnlyArray.of(true, false),
            "my-attr6", JavaOnlyArray.of(22, 44),
        )
        val links = JavaOnlyArray.of(
            JavaOnlyMap.of(
                "context",
                JavaOnlyMap.of(
                    "spanId",
                    "1111000011110000",
                    "traceId",
                    "22220000222200002222000022220000",
                ),
                "attributes",
                JavaOnlyMap.of(
                    "link-attr-1",
                    "my-link-attr"
                )
            ),
            JavaOnlyMap.of(
                "context",
                JavaOnlyMap.of(
                    "spanId",
                    "6666000066660000",
                    "traceId",
                    "77770000777700007777000077770000",
                )
            )
        )

        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "my-span", "CLIENT", 1718386928001.0, attributes, links,
            "", promise
        )

        tracerProviderModule.endSpan("span_0", 1728386928001.0)

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]
        assertEquals("my-span", span1.name)
        assertEquals(SpanKind.CLIENT, span1.kind)
        assertEquals(1718386928001000000, span1.startEpochNanos)

        assertEquals(6 + extraAttributes.size, span1.attributes.size())
        assertEquals("some-string", span1.attributes.get(AttributeKey.stringKey("my-attr1")))
        assertEquals("true", span1.attributes.get(AttributeKey.stringKey("my-attr2")))
        assertEquals("344.0", span1.attributes.get(AttributeKey.stringKey("my-attr3")))
        assertEquals("[str1, str2]", span1.attributes.get(AttributeKey.stringKey("my-attr4")))
        assertEquals("[true, false]", span1.attributes.get(AttributeKey.stringKey("my-attr5")))
        assertEquals("[22.0, 44.0]", span1.attributes.get(AttributeKey.stringKey("my-attr6")))
        for (attr in extraAttributes) {
            assertNotNull(span1.attributes.get(AttributeKey.stringKey(attr)))
        }

        assertEquals(3, span1.links.size)
        assertEquals("END_SESSION_PART", span1.links[0].attributes.get(AttributeKey.stringKey("emb.link_type")))
        assertEquals("1111000011110000", span1.links[1].spanContext.spanId)
        assertEquals("22220000222200002222000022220000", span1.links[1].spanContext.traceId)
        assertEquals(1, span1.links[1].attributes.size())
        assertEquals("my-link-attr", span1.links[1].attributes.get(AttributeKey.stringKey("link-attr-1")))
        assertEquals("6666000066660000", span1.links[2].spanContext.spanId)
        assertEquals("77770000777700007777000077770000", span1.links[2].spanContext.traceId)
        assertEquals(0, span1.links[2].attributes.size())

        assertEquals(1728386928001000000, span1.endEpochNanos)
    }

    @Test
    fun startSpanWithParent() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "parent-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_1",
            "child-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "span_0", promise
        )
        tracerProviderModule.endSpan("span_0", 0.0)
        tracerProviderModule.endSpan("span_1", 0.0)

        var parentSpanContext: ReadableMap?
        var childSpanContext: ReadableMap?

        argumentCaptor<WritableMap>().apply {
            verify(promise, times(2)).resolve(capture())
            assertEquals(2, allValues.size)
            parentSpanContext = allValues[0]
            childSpanContext = allValues[1]
        }

        assertEquals(2, spanProcessor.spans.size)

        val parentSpan = spanProcessor.spans[0]
        val childSpan = spanProcessor.spans[1]

        assertEquals(SpanId.getInvalid(), parentSpan.parentSpanId)
        assertEquals(parentSpanContext?.getString("spanId"), childSpan.parentSpanId)
        assertEquals(parentSpanContext?.getString("traceId"), childSpanContext?.getString("traceId"))
    }

    @Test
    fun startSpanWithEndedParent() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "parent-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.endSpan("span_0", 0.0)

        tracerProviderModule.startSpan(
            "test", "v1", "", "span_1",
            "child-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "span_0", promise
        )
        tracerProviderModule.endSpan("span_1", 0.0)

        var parentSpanContext: ReadableMap?
        var childSpanContext: ReadableMap?

        argumentCaptor<WritableMap>().apply {
            verify(promise, times(2)).resolve(capture())
            assertEquals(2, allValues.size)
            parentSpanContext = allValues[0]
            childSpanContext = allValues[1]
        }

        assertEquals(2, spanProcessor.spans.size)

        val parentSpan = spanProcessor.spans[0]
        val childSpan = spanProcessor.spans[1]

        assertEquals(SpanId.getInvalid(), parentSpan.parentSpanId)
        assertEquals(parentSpanContext?.getString("spanId"), childSpan.parentSpanId)
        assertEquals(parentSpanContext?.getString("traceId"), childSpanContext?.getString("traceId"))
    }

    @Test
    fun startSpanWithEndedParentAfterClear() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "parent-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.endSpan("span_0", 0.0)
        tracerProviderModule.clearCompletedSpans()

        tracerProviderModule.startSpan(
            "test", "v1", "", "span_1",
            "child-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "span_0", promise
        )
        tracerProviderModule.endSpan("span_1", 0.0)

        var parentSpanContext: ReadableMap?
        var childSpanContext: ReadableMap?

        argumentCaptor<WritableMap>().apply {
            verify(promise, times(2)).resolve(capture())
            assertEquals(2, allValues.size)
            parentSpanContext = allValues[0]
            childSpanContext = allValues[1]
        }

        assertEquals(2, spanProcessor.spans.size)

        val parentSpan = spanProcessor.spans[0]
        val childSpan = spanProcessor.spans[1]

        assertEquals(SpanId.getInvalid(), parentSpan.parentSpanId)
        assertEquals(SpanId.getInvalid(), childSpan.parentSpanId)
        assertNotEquals(parentSpanContext?.getString("traceId"), childSpanContext?.getString("traceId"))
    }

    @Test
    fun setAttributes() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "my-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.setAttributes(
            "span_0",
            JavaOnlyMap.of(
                "my-attr1", "some-string",
                "my-attr2", true,
                "my-attr3", 344,
                "my-attr4", JavaOnlyArray.of("str1", "str2"),
                "my-attr5", JavaOnlyArray.of(true, false),
                "my-attr6", JavaOnlyArray.of(22, 44),
            )
        )
        tracerProviderModule.endSpan("span_0", 0.0)

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]

        assertEquals(6 + extraAttributes.size, span1.attributes.size())
        assertEquals("some-string", span1.attributes.get(AttributeKey.stringKey("my-attr1")))
        assertEquals("true", span1.attributes.get(AttributeKey.stringKey("my-attr2")))
        assertEquals("344.0", span1.attributes.get(AttributeKey.stringKey("my-attr3")))
        assertEquals("[str1, str2]", span1.attributes.get(AttributeKey.stringKey("my-attr4")))
        assertEquals("[true, false]", span1.attributes.get(AttributeKey.stringKey("my-attr5")))
        assertEquals("[22.0, 44.0]", span1.attributes.get(AttributeKey.stringKey("my-attr6")))
        for (attr in extraAttributes) {
            assertNotNull(span1.attributes.get(AttributeKey.stringKey(attr)))
        }
    }

    @Test
    fun setAttributesEmptyArray() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "my-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.setAttributes(
            "span_0",
            JavaOnlyMap.of(
                "my-attr1",
                "some-string",
                "my-attr2",
                JavaOnlyArray(),
            )
        )
        tracerProviderModule.endSpan("span_0", 0.0)

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]

        assertEquals(2 + extraAttributes.size, span1.attributes.size())
        assertEquals("some-string", span1.attributes.get(AttributeKey.stringKey("my-attr1")))
        assertEquals("[]", span1.attributes.get(AttributeKey.stringKey("my-attr2")))
    }

    @Test
    fun setAttributesArrayWithNulls() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "my-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.setAttributes(
            "span_0",
            JavaOnlyMap.of(
                "my-attr1",
                "some-string",
                "my-attr2",
                JavaOnlyArray.of(true, null),
            )
        )
        tracerProviderModule.endSpan("span_0", 0.0)

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]

        assertEquals(1 + extraAttributes.size, span1.attributes.size())
        assertEquals("some-string", span1.attributes.get(AttributeKey.stringKey("my-attr1")))
        assertNull(span1.attributes.get(AttributeKey.stringKey("my-attr2")))
    }

    @Test
    fun setAttributesMixedTypeArray() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "my-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.setAttributes(
            "span_0",
            JavaOnlyMap.of(
                "my-attr1",
                "some-string",
                "my-attr2",
                JavaOnlyArray.of(1, "str1"),
            )
        )
        tracerProviderModule.endSpan("span_0", 0.0)

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]

        assertEquals(1 + extraAttributes.size, span1.attributes.size())
        assertEquals("some-string", span1.attributes.get(AttributeKey.stringKey("my-attr1")))
        assertNull(span1.attributes.get(AttributeKey.stringKey("my-attr2")))
    }

    @Test
    fun addEvent() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "my-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.addEvent(
            "span_0",
            "my-1st-event",
            JavaOnlyMap.of("my-attr1", "some-string"),
            0.0
        )
        tracerProviderModule.addEvent(
            "span_0",
            "my-2nd-event",
            JavaOnlyMap.of("my-attr2", "other-string"),
            1518386928052.0
        )
        tracerProviderModule.endSpan("span_0", 0.0)

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]

        assertEquals(2, span1.events.size)

        assertEquals("my-1st-event", span1.events[0].name)
        assertEquals(1, span1.events[0].attributes.size())
        assertEquals("some-string", span1.events[0].attributes.get(AttributeKey.stringKey("my-attr1")))

        assertEquals("my-2nd-event", span1.events[1].name)
        assertEquals(1, span1.events[1].attributes.size())
        assertEquals("other-string", span1.events[1].attributes.get(AttributeKey.stringKey("my-attr2")))
        assertEquals(1518386928052000000, span1.events[1].epochNanos)
    }

    @Test
    fun invalidTimesFallBackToNow() {
        // A span given no time (0.0) records native "now", which is what an invalid time should fall back to
        startAndEndSpanWithEvent("control", 0.0)
        val invalidTimes = listOf(Double.NaN, Double.POSITIVE_INFINITY, -1.0, 1e16)
        for (time in invalidTimes) {
            startAndEndSpanWithEvent("invalid $time", time)
        }

        val control = spanProcessor.spans.single { it.name == "control" }
        val invalidSpans = spanProcessor.spans.filter { it.name != "control" }
        assertEquals(invalidTimes.size, invalidSpans.size)

        val toleranceMs = 1000.0
        for (span in invalidSpans) {
            assertEquals(span.name, millis(control.startEpochNanos), millis(span.startEpochNanos), toleranceMs)
            assertEquals(span.name, millis(control.events[0].epochNanos), millis(span.events[0].epochNanos), toleranceMs)
            assertEquals(span.name, millis(control.endEpochNanos), millis(span.endEpochNanos), toleranceMs)
        }
    }

    @Test
    fun explicitTimesMoveToSdkClock() {
        val start = 1718386928001.0
        val event = 1718386928052.0
        val end = 1718386929001.0
        // An offset below 2 ms is rounding noise between the two clocks and is not applied
        val cases = listOf(5000L to 5000L, -5000L to -5000L, 2L to 2L, -2L to -2L, 1L to 0L, -1L to 0L)
        for ((offsetMs, expectedShiftMs) in cases) {
            val name = "offset $offsetMs"
            startAndEndSpanWithEvent(name, start, event, end, moduleWithClockOffset(offsetMs))

            val span = spanProcessor.spans.single { it.name == name }
            assertEquals(name, nanos(start + expectedShiftMs), span.startEpochNanos)
            assertEquals(name, nanos(event + expectedShiftMs), span.events[0].epochNanos)
            assertEquals(name, nanos(end + expectedShiftMs), span.endEpochNanos)
        }
    }

    @Test
    fun clockChangeMidSpanKeepsDuration() {
        var wallStepMs = 0L
        val module = EmbraceTracerProviderModuleImpl(
            JavaOnlyMapMapBuilder(),
            sdkClockMs = { WALL_CLOCK_MS },
            wallClockMs = { WALL_CLOCK_MS + wallStepMs }
        )
        module.setupTracer("test", "v1", "")
        val start = 1718386928001.0

        module.startSpan(
            "test", "v1", "", "clock change",
            "clock change", "", start, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        // The wall clock is set 5 s forward, then the span ends 1 s after it started
        wallStepMs = 5000L
        module.addEvent("clock change", "my-event", JavaOnlyMap(), start + 500 + wallStepMs)
        module.endSpan("clock change", start + 1000 + wallStepMs)

        val span = spanProcessor.spans.single { it.name == "clock change" }
        assertEquals(nanos(start), span.startEpochNanos)
        assertEquals(nanos(start + 500), span.events[0].epochNanos)
        assertEquals(nanos(start + 1000), span.endEpochNanos)
    }

    @Test
    fun noTimeAndOutOfRangeTimesIgnoreClockOffset() {
        // Native stamps these itself, already in its own clock, so a 1 hour offset must not move them
        val hourAhead = moduleWithClockOffset(3_600_000L)
        val hourBehind = moduleWithClockOffset(-3_600_000L)
        startAndEndSpanWithEvent("control", 0.0)
        val cases = mapOf(
            "no time" to (hourAhead to 0.0),
            "invalid" to (hourAhead to -1.0),
            "past the upper bound once shifted" to (hourAhead to 9_223_372_036_000.0),
            "below zero once shifted" to (hourBehind to 5000.0)
        )
        for ((name, case) in cases) {
            val (module, time) = case
            startAndEndSpanWithEvent(name, time, time, time, module)
        }

        val control = spanProcessor.spans.single { it.name == "control" }
        val offsetSpans = spanProcessor.spans.filter { it.name != "control" }
        assertEquals(cases.size, offsetSpans.size)

        val toleranceMs = 1000.0
        for (span in offsetSpans) {
            assertEquals(span.name, millis(control.startEpochNanos), millis(span.startEpochNanos), toleranceMs)
            assertEquals(span.name, millis(control.events[0].epochNanos), millis(span.events[0].epochNanos), toleranceMs)
            assertEquals(span.name, millis(control.endEpochNanos), millis(span.endEpochNanos), toleranceMs)
        }
    }

    @Test
    fun defaultClocksAreSdkAndWallClock() {
        mockkObject(Embrace)
        try {
            val offsetMs = 3_600_000L
            every { Embrace.getSdkCurrentTimeMs() } answers { System.currentTimeMillis() + offsetMs }
            val module = EmbraceTracerProviderModuleImpl(JavaOnlyMapMapBuilder())
            module.setupTracer("test", "v1", "")
            val start = 1718386928001.0
            startAndEndSpanWithEvent("default clocks", start, start, start, module)

            val span = spanProcessor.spans.single { it.name == "default clocks" }
            // The two clocks are read one after the other, so the offset can come out a little short
            assertEquals(start + offsetMs, millis(span.startEpochNanos), 100.0)
        } finally {
            unmockkObject(Embrace)
        }
    }

    private fun startAndEndSpanWithEvent(name: String, time: Double) {
        startAndEndSpanWithEvent(name, time, time, time, tracerProviderModule)
    }

    private fun startAndEndSpanWithEvent(
        name: String,
        start: Double,
        event: Double,
        end: Double,
        module: EmbraceTracerProviderModuleImpl
    ) {
        module.startSpan(
            "test", "v1", "", name,
            name, "", start, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        module.addEvent(name, "my-event", JavaOnlyMap(), event)
        module.endSpan(name, end)
    }

    private fun millis(epochNanos: Long): Double = epochNanos / 1_000_000.0

    private fun nanos(epochMs: Double): Long = epochMs.toLong() * 1_000_000

    @Test
    fun addLinks() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "my-span", "", 1718386928001.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.addLinks(
            "span_0",
            JavaOnlyArray.of(
                JavaOnlyMap.of(
                    "context",
                    JavaOnlyMap.of(
                        "spanId",
                        "1111000011110000",
                        "traceId",
                        "22220000222200002222000022220000",
                    ),
                    "attributes",
                    JavaOnlyMap.of(
                        "link-attr-1",
                        "my-link-attr"
                    )
                ),
                JavaOnlyMap.of(
                    "context",
                    JavaOnlyMap.of(
                        "spanId",
                        "6666000066660000",
                        "traceId",
                        "77770000777700007777000077770000",
                    )
                )
            )
        )
        tracerProviderModule.endSpan("span_0", 0.0)

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]

        assertEquals(3, span1.links.size)
        assertEquals("END_SESSION_PART", span1.links[0].attributes.get(AttributeKey.stringKey("emb.link_type")))
        assertEquals("1111000011110000", span1.links[1].spanContext.spanId)
        assertEquals("22220000222200002222000022220000", span1.links[1].spanContext.traceId)
        assertEquals(1, span1.links[1].attributes.size())
        assertEquals("my-link-attr", span1.links[1].attributes.get(AttributeKey.stringKey("link-attr-1")))
        assertEquals("6666000066660000", span1.links[2].spanContext.spanId)
        assertEquals("77770000777700007777000077770000", span1.links[2].spanContext.traceId)
        assertEquals(0, span1.links[2].attributes.size())
    }

    @Test
    fun setStatus() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "my-span-1", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.setStatus("span_0", JavaOnlyMap.of("code", "ERROR", "message", "some message"))
        tracerProviderModule.endSpan("span_0", 0.0)

        tracerProviderModule.startSpan(
            "test", "v1", "", "span_1",
            "my-span-2", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.setStatus("span_1", JavaOnlyMap.of("code", "OK"))
        tracerProviderModule.endSpan("span_1", 0.0)

        assertEquals(2, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]
        assertEquals(StatusCode.ERROR, span1.status.statusCode)
        assertEquals("some message", span1.status.description)

        val span2 = spanProcessor.spans[1]
        assertEquals(StatusCode.OK, span2.status.statusCode)
        assertEquals("", span2.status.description)
    }

    @Test
    fun updateName() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "my-span-1", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.updateName("span_0", "my-updated-span-name")
        tracerProviderModule.endSpan("span_0", 0.0)

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]
        assertEquals("my-updated-span-name", span1.name)
    }

    @Test
    fun startSpanInvalidKind() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "my-span", "foo", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.endSpan("span_0", 0.0)

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]

        assertEquals("my-span", span1.name)
        assertEquals(SpanKind.INTERNAL, span1.kind)
    }

    @Test
    fun setStatusInvalid() {
        tracerProviderModule.startSpan(
            "test", "v1", "", "span_0",
            "my-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.setStatus("span_0", JavaOnlyMap.of("code", "foo"))
        tracerProviderModule.endSpan("span_0", 0.0)

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]

        assertEquals("my-span", span1.name)
        assertEquals(StatusCode.UNSET, span1.status.statusCode)
    }

    @Test
    fun startSpanWithSchemaURL() {
        // schemaUrl should form part of the unique key so should not find the tracer we setup
        // in beforeEach if we set a different value
        tracerProviderModule.startSpan(
            "test", "v1", "schema", "span_0",
            "my-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.endSpan("span_0", 0.0)

        assertEquals(0, spanProcessor.spans.size)

        // Create a tracer with that schemaUrl, should work now
        tracerProviderModule.setupTracer("test", "v1", "schema")
        tracerProviderModule.startSpan(
            "test", "v1", "schema", "span_0",
            "my-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.endSpan("span_0", 0.0)

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]
        assertEquals("my-span", span1.name)
        assertTrue(span1.hasEnded())
    }

    @Test
    fun embraceSDKNotStarted() {
        mockkObject(Embrace)
        try {
            every { Embrace.isStarted } returns false
            val module = EmbraceTracerProviderModuleImpl()

            // Operations are noops that shouldn't error. With the SDK reported as not
            // started, setupTracer registers no tracer, so startSpan rejects.
            module.setupTracer("test", "v1", "")
            module.startSpan(
                "test", "v1", "schema", "span_0",
                "my-span", "", 0.0, JavaOnlyMap(), JavaOnlyArray(),
                "", promise
            )

            argumentCaptor<WritableMap>().apply {
                verify(promise, times(0)).resolve(capture())
                assertEquals(0, allValues.size)
            }

            argumentCaptor<String, String>().apply {
                verify(promise, times(1)).reject(this.first.capture(), this.second.capture())
                assertEquals(1, this.second.allValues.size)
                assertEquals(this.second.allValues[0], "tracer not found")
            }
        } finally {
            unmockkObject(Embrace)
        }
    }
}
