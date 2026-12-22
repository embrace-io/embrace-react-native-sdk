package io.embrace.rnembracecoretest

import android.os.Looper
import com.facebook.react.bridge.JavaOnlyArray
import com.facebook.react.bridge.JavaOnlyMap
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import io.embrace.android.embracesdk.Embrace
import io.embrace.rnembracecore.EmbraceTracerProviderModuleImpl
import io.embrace.rnembracecore.WritableMapBuilder
import io.mockk.every
import io.mockk.mockkObject
import io.mockk.unmockkObject
import io.opentelemetry.kotlin.tracing.SpanKind
import io.opentelemetry.kotlin.tracing.StatusCode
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

private const val INVALID_SPAN_ID = "0000000000000000"
private const val INVALID_TRACE_ID = "00000000000000000000000000000000"

class JavaOnlyMapMapBuilder : WritableMapBuilder {
    override fun build(): WritableMap {
        return JavaOnlyMap()
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class EmbraceTracerProviderModuleTest {
    companion object {
        private lateinit var tracerProviderModule: EmbraceTracerProviderModuleImpl
        private val spanProcessor = TestSpanProcessor()
        private val promise: Promise = mock()
        private var extraAttributes: List<String> = listOf()
        private var sdkStarted = false
    }

    @Before
    fun setUp() {
        if (!sdkStarted) {
            Embrace.start(RuntimeEnvironment.getApplication()) {
                otel {
                    addSpanProcessor(spanProcessor)
                }
            }
            shadowOf(Looper.getMainLooper()).idle()
            assertTrue(Embrace.isStarted)

            tracerProviderModule = EmbraceTracerProviderModuleImpl(JavaOnlyMapMapBuilder())
            tracerProviderModule.setupTracer("test", "v1", "")

            extraAttributes = listOf("emb.process_identifier", "emb.type", "emb.user_session_id", "emb.session_part_id")
            sdkStarted = true
        }
        spanProcessor.spans.clear()
        clearInvocations(promise)
    }

    @Test
    fun basicProviderExport() {
        val tracer = Embrace.getOpenTelemetry().tracerProvider.getTracer("basic-provider-export")
        val span = tracer.startSpan("my-span")
        span.end()

        assertEquals(1, spanProcessor.spans.size)

        val span1 = spanProcessor.spans[0]
        assertEquals("my-span", span1.name)
        assertTrue(span1.isEnded)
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
        assertTrue(span1.isEnded)

        argumentCaptor<WritableMap>().apply {
            verify(promise, times(1)).resolve(capture())
            assertEquals(1, allValues.size)
            assertNotEquals(allValues[0].getString("spanId"), INVALID_SPAN_ID)
            assertNotEquals(allValues[0].getString("traceId"), INVALID_TRACE_ID)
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
        assertEquals(SpanKind.CLIENT, span1.spanKind)
        assertEquals(1718386928001000000, span1.startTimestamp)

        assertEquals(6 + extraAttributes.size, span1.attributes.size)
        assertEquals("some-string", span1.attributes["my-attr1"])
        assertEquals(true, span1.attributes["my-attr2"])
        assertEquals(344.0, span1.attributes["my-attr3"])
        assertEquals(listOf("str1", "str2"), span1.attributes["my-attr4"])
        assertEquals(listOf(true, false), span1.attributes["my-attr5"])
        assertEquals(listOf(22.0, 44.0), span1.attributes["my-attr6"])
        for (attr in extraAttributes) {
            assertNotNull(span1.attributes[attr])
        }

        assertEquals(3, span1.links.size)
        // Links given at creation are applied before the span starts, so they come ahead of the SDK's session part link
        assertEquals("END_SESSION_PART", span1.links[2].attributes["emb.link_type"])
        assertEquals("1111000011110000", span1.links[0].spanContext.spanId)
        assertEquals("22220000222200002222000022220000", span1.links[0].spanContext.traceId)
        assertEquals(1, span1.links[0].attributes.size)
        assertEquals("my-link-attr", span1.links[0].attributes["link-attr-1"])
        assertEquals("6666000066660000", span1.links[1].spanContext.spanId)
        assertEquals("77770000777700007777000077770000", span1.links[1].spanContext.traceId)
        assertEquals(0, span1.links[1].attributes.size)

        assertEquals(1728386928001000000, span1.endTimestamp)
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

        assertEquals(INVALID_SPAN_ID, parentSpan.parent.spanId)
        assertEquals(parentSpanContext?.getString("spanId"), childSpan.parent.spanId)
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

        assertEquals(INVALID_SPAN_ID, parentSpan.parent.spanId)
        assertEquals(parentSpanContext?.getString("spanId"), childSpan.parent.spanId)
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

        assertEquals(INVALID_SPAN_ID, parentSpan.parent.spanId)
        assertEquals(INVALID_SPAN_ID, childSpan.parent.spanId)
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

        assertEquals(6 + extraAttributes.size, span1.attributes.size)
        assertEquals("some-string", span1.attributes["my-attr1"])
        assertEquals(true, span1.attributes["my-attr2"])
        assertEquals(344.0, span1.attributes["my-attr3"])
        assertEquals(listOf("str1", "str2"), span1.attributes["my-attr4"])
        assertEquals(listOf(true, false), span1.attributes["my-attr5"])
        assertEquals(listOf(22.0, 44.0), span1.attributes["my-attr6"])
        for (attr in extraAttributes) {
            assertNotNull(span1.attributes[attr])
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

        assertEquals(2 + extraAttributes.size, span1.attributes.size)
        assertEquals("some-string", span1.attributes["my-attr1"])
        assertEquals(emptyList<String>(), span1.attributes["my-attr2"])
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

        assertEquals(1 + extraAttributes.size, span1.attributes.size)
        assertEquals("some-string", span1.attributes["my-attr1"])
        assertNull(span1.attributes["my-attr2"])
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

        assertEquals(1 + extraAttributes.size, span1.attributes.size)
        assertEquals("some-string", span1.attributes["my-attr1"])
        assertNull(span1.attributes["my-attr2"])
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
        assertEquals(1, span1.events[0].attributes.size)
        assertEquals("some-string", span1.events[0].attributes["my-attr1"])

        assertEquals("my-2nd-event", span1.events[1].name)
        assertEquals(1, span1.events[1].attributes.size)
        assertEquals("other-string", span1.events[1].attributes["my-attr2"])
        assertEquals(1518386928052000000, span1.events[1].timestamp)
    }

    @Test
    fun invalidTimesFallBackToNow() {
        // A span given no time (0.0) records native "now", which is what an invalid time should fall back to
        startAddEventAndEnd("control", 0.0)
        val invalidTimes = listOf(Double.NaN, Double.POSITIVE_INFINITY, -1.0, 1e16)
        for (time in invalidTimes) {
            startAddEventAndEnd("invalid $time", time)
        }

        val control = spanProcessor.spans.single { it.name == "control" }
        val invalidSpans = spanProcessor.spans.filter { it.name != "control" }
        assertEquals(invalidTimes.size, invalidSpans.size)

        val toleranceMs = 1000.0
        for (span in invalidSpans) {
            assertEquals(span.name, millis(control.startTimestamp), millis(span.startTimestamp), toleranceMs)
            assertEquals(span.name, millis(control.events[0].timestamp), millis(span.events[0].timestamp), toleranceMs)
            assertEquals(span.name, millis(control.endTimestamp!!), millis(span.endTimestamp!!), toleranceMs)
        }
    }

    private fun startAddEventAndEnd(name: String, time: Double) {
        tracerProviderModule.startSpan(
            "test", "v1", "", name,
            name, "", time, JavaOnlyMap(), JavaOnlyArray(),
            "", promise
        )
        tracerProviderModule.addEvent(name, "my-event", JavaOnlyMap(), time)
        tracerProviderModule.endSpan(name, time)
    }

    private fun millis(epochNanos: Long): Double = epochNanos / 1_000_000.0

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
        assertEquals("END_SESSION_PART", span1.links[0].attributes["emb.link_type"])
        assertEquals("1111000011110000", span1.links[1].spanContext.spanId)
        assertEquals("22220000222200002222000022220000", span1.links[1].spanContext.traceId)
        assertEquals(1, span1.links[1].attributes.size)
        assertEquals("my-link-attr", span1.links[1].attributes["link-attr-1"])
        assertEquals("6666000066660000", span1.links[2].spanContext.spanId)
        assertEquals("77770000777700007777000077770000", span1.links[2].spanContext.traceId)
        assertEquals(0, span1.links[2].attributes.size)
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
        assertNull(span2.status.description)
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
        assertEquals(SpanKind.INTERNAL, span1.spanKind)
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
        assertTrue(span1.isEnded)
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
