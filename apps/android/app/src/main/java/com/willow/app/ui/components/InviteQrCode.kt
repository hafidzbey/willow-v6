package com.willow.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.willow.app.R
import com.willow.app.ui.theme.DeepInk
import com.willow.app.ui.theme.WillowIris
import com.willow.app.ui.theme.WillowTheme

/**
 * Self-contained Version 2-M QR code generator (25x25 modules, alphanumeric mode, Reed-Solomon M)
 * ported faithfully from apps/product_demo/components/invite-qr.tsx.
 */
private object WillowQrEncoder {
    private const val QR_SIZE = 25
    private val gfExp = IntArray(256)
    private val gfLog = IntArray(256)
    private val alphaNum = mutableMapOf<Char, Int>()
    private val formatData = intArrayOf(
        0x5412, 0x5125, 0x5E7C, 0x5B4B,
        0x45F9, 0x40CE, 0x4F97, 0x4AA0,
    )

    init {
        var v = 1
        for (i in 0 until 255) {
            gfExp[i] = v
            gfLog[v] = i
            v = (v * 2) xor if (v >= 128) 0x11D else 0
        }
        gfExp[255] = 1
        "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:".forEachIndexed { i, c ->
            alphaNum[c] = i
        }
    }

    private fun gfMul(a: Int, b: Int): Int =
        if (a == 0 || b == 0) 0 else gfExp[(gfLog[a] + gfLog[b]) % 255]

    private fun rsEncode(data: IntArray, ecCount: Int): IntArray {
        val gen = IntArray(ecCount + 1)
        gen[0] = 1
        for (i in 0 until ecCount) {
            for (j in i downTo 0) {
                gen[j + 1] = gen[j + 1] xor gfMul(gen[j], gfExp[i])
            }
        }
        val rem = IntArray(data.size + ecCount)
        data.copyInto(rem)
        for (i in data.indices) {
            if (rem[i] != 0) {
                val factor = gfLog[rem[i]]
                for (j in 0..ecCount) {
                    rem[i + j] = rem[i + j] xor gfMul(gen[j], factor)
                }
            }
        }
        return rem.copyOfRange(data.size, rem.size)
    }

    private fun pushBits(bits: MutableList<Int>, value: Int, count: Int) {
        for (i in count - 1 downTo 0) {
            bits.add((value shr i) and 1)
        }
    }

    private fun encodeAlphanumeric(text: String): IntArray {
        val upper = text.uppercase().filter { it in alphaNum }
        val charCount = upper.length.coerceAtMost(43)
        val bits = mutableListOf<Int>()
        pushBits(bits, 0b0010, 4)
        pushBits(bits, charCount, 9)

        var i = 0
        while (i < charCount) {
            if (i + 1 < charCount) {
                val pair = (alphaNum[upper[i]] ?: 0) * 45 + (alphaNum[upper[i + 1]] ?: 0)
                pushBits(bits, pair, 11)
                i += 2
            } else {
                pushBits(bits, alphaNum[upper[i]] ?: 0, 6)
                i += 1
            }
        }

        pushBits(bits, 0, minOf(4, 8 * 44 - bits.size))
        while (bits.size % 8 != 0) bits.add(0)
        var pi = 0
        val totalBits = 44 * 8
        while (bits.size < totalBits) {
            pushBits(bits, if (pi++ % 2 == 0) 0xEC else 0x11, 8)
        }

        return IntArray(bits.size / 8) { byteIdx ->
            var b = 0
            for (j in 0 until 8) {
                b = (b shl 1) or bits[byteIdx * 8 + j]
            }
            b
        }
    }

    private fun isFinder(r: Int, c: Int): Boolean =
        (r <= 7 && c <= 7) || (r <= 7 && c >= QR_SIZE - 8) || (r >= QR_SIZE - 8 && c <= 7)

    private fun placeFinder(modules: Array<BooleanArray>, row: Int, col: Int) {
        for (r in 0 until 7) {
            for (c in 0 until 7) {
                val outer = r == 0 || r == 6 || c == 0 || c == 6
                val center = r in 2..4 && c in 2..4
                modules[row + r][col + c] = outer || center
            }
        }
    }

    private fun applyMask(pattern: Int, modules: Array<BooleanArray>): Array<BooleanArray> {
        val out = Array(QR_SIZE) { r -> modules[r].copyOf() }
        for (r in 0 until QR_SIZE) {
            for (c in 0 until QR_SIZE) {
                if (isFinder(r, c) || r == 6 || c == 6 ||
                    (r in 0..7 && c >= QR_SIZE - 8) ||
                    (r >= QR_SIZE - 8 && c in 0..7)
                ) continue
                val mask = when (pattern) {
                    0 -> (r + c) % 2 == 0
                    1 -> r % 2 == 0
                    2 -> c % 3 == 0
                    3 -> (r + c) % 3 == 0
                    4 -> ((r / 2) + (c / 3)) % 2 == 0
                    5 -> (r * c) % 2 + (r * c) % 3 == 0
                    6 -> ((r * c) % 2 + (r * c) % 3) % 2 == 0
                    else -> ((r * c) % 3 + (r + c) % 2) % 2 == 0
                }
                if (mask) out[r][c] = !out[r][c]
            }
        }
        return out
    }

    private fun placeFormat(modules: Array<BooleanArray>, pattern: Int) {
        val bits = formatData.getOrElse(pattern) { 0x5412 }
        val positions = mutableListOf<Pair<Int, Int>>()
        for (i in 0..8) if (i != 6) positions.add(i to 8)
        for (i in QR_SIZE - 8 until QR_SIZE) positions.add(8 to i)
        for (i in 0..8) if (i != 6) positions.add((QR_SIZE - 1 - i) to 8)
        for (i in QR_SIZE - 8 until QR_SIZE) positions.add(8 to (QR_SIZE - 1 - i))

        for (i in 0 until 15) {
            val bit = ((bits shr (14 - i)) and 1) == 1
            val (r, c) = positions.getOrElse(i) { 0 to 0 }
            if (r in 0 until QR_SIZE && c in 0 until QR_SIZE) {
                modules[r][c] = bit
            }
        }
    }

    private fun penaltyScore(modules: Array<BooleanArray>): Int {
        var score = 0
        for (r in 0 until QR_SIZE) {
            var run = 1
            for (c in 1 until QR_SIZE) {
                if (modules[r][c] == modules[r][c - 1]) run++ else {
                    if (run >= 5) score += run + 3
                    run = 1
                }
            }
            if (run >= 5) score += run + 3
        }
        for (c in 0 until QR_SIZE) {
            var run = 1
            for (r in 1 until QR_SIZE) {
                if (modules[r][c] == modules[r - 1][c]) run++ else {
                    if (run >= 5) score += run + 3
                    run = 1
                }
            }
            if (run >= 5) score += run + 3
        }
        for (r in 0 until QR_SIZE - 1) {
            for (c in 0 until QR_SIZE - 1) {
                val v = modules[r][c]
                if (modules[r + 1][c] == v && modules[r][c + 1] == v && modules[r + 1][c + 1] == v) {
                    score += 3
                }
            }
        }
        var dark = 0
        for (r in 0 until QR_SIZE) for (c in 0 until QR_SIZE) if (modules[r][c]) dark++
        val ratio = (dark * 100) / (QR_SIZE * QR_SIZE)
        score += kotlin.math.abs((ratio / 5) - 10) * 10
        return score
    }

    fun generate(text: String): Array<BooleanArray> {
        val data = encodeAlphanumeric(text)
        val ec = rsEncode(data, 18)
        val allBytes = IntArray(44 + 18)
        data.copyInto(allBytes, 0)
        ec.copyInto(allBytes, 44)

        val modules = Array(QR_SIZE) { BooleanArray(QR_SIZE) }
        placeFinder(modules, 0, 0)
        placeFinder(modules, 0, QR_SIZE - 7)
        placeFinder(modules, QR_SIZE - 7, 0)

        for (i in 8 until QR_SIZE) {
            if (i % 2 == 0) {
                modules[6][i] = true
                modules[i][6] = true
            }
        }

        val bits = mutableListOf<Boolean>()
        for (byte in allBytes) {
            for (i in 7 downTo 0) {
                bits.add(((byte shr i) and 1) == 1)
            }
        }

        var bitIdx = 0
        var col = QR_SIZE - 1
        while (col >= 0) {
            if (col == 6) {
                col = 5
                continue
            }
            for (row in 0 until QR_SIZE) {
                val actualRow = if (col % 4 == 0) QR_SIZE - 1 - row else row
                for (c in intArrayOf(col, col - 1)) {
                    if (c < 0 || c == 6) continue
                    if (isFinder(actualRow, c) || actualRow == 6) continue
                    if (actualRow >= QR_SIZE - 8 && c <= 7) continue
                    if (bitIdx < bits.size) {
                        modules[actualRow][c] = bits[bitIdx++]
                    }
                }
            }
            col -= 2
        }

        var bestScore = Int.MAX_VALUE
        var best = modules
        for (mask in 0 until 8) {
            val candidate = applyMask(mask, modules)
            placeFormat(candidate, mask)
            val s = penaltyScore(candidate)
            if (s < bestScore) {
                bestScore = s
                best = candidate
            }
        }
        return best
    }
}

@Composable
fun InviteQrCode(
    value: String,
    label: String? = null,
    size: Dp = 176.dp,
    modifier: Modifier = Modifier,
) {
    val modules = remember(value) { WillowQrEncoder.generate(value) }
    val cd = stringResource(R.string.cd_qr_code)

    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Canvas(
            modifier = Modifier
                .size(size)
                .clip(RoundedCornerShape(12.dp))
                .background(Color.White)
                .semantics { contentDescription = cd }
        ) {
            val count = modules.size
            val moduleSize = this.size.width / (count + 6f)
            val padding = moduleSize * 3f
            drawRect(color = Color.White, size = this.size)
            for (r in 0 until count) {
                for (c in 0 until count) {
                    if (modules[r][c]) {
                        drawRect(
                            color = DeepInk,
                            topLeft = Offset(padding + c * moduleSize, padding + r * moduleSize),
                            size = Size(moduleSize + 0.5f, moduleSize + 0.5f),
                        )
                    }
                }
            }
            val logoSize = moduleSize * 5.2f
            val logoX = padding + (count * moduleSize - logoSize) / 2f
            val logoY = padding + (count * moduleSize - logoSize) / 2f
            drawRoundRect(
                color = Color.White,
                topLeft = Offset(logoX - 4f, logoY - 4f),
                size = Size(logoSize + 8f, logoSize + 8f),
                cornerRadius = CornerRadius(6f, 6f),
            )
            val cx = logoX + logoSize / 2f
            val cy = logoY + logoSize / 2f
            val s = logoSize * 0.34f
            val wPath = Path().apply {
                moveTo(cx - s, cy - s * 0.55f)
                lineTo(cx - s * 0.5f, cy + s * 0.65f)
                lineTo(cx, cy - s * 0.55f)
                lineTo(cx + s * 0.5f, cy + s * 0.65f)
                lineTo(cx + s, cy - s * 0.55f)
            }
            drawPath(
                wPath,
                color = WillowIris,
                style = Stroke(width = (moduleSize * 0.55f).coerceAtLeast(3f), cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
        }
        if (label != null) {
            Text(
                text = label,
                style = MaterialTheme.typography.bodySmall,
                color = WillowTheme.colors.muted,
            )
        }
    }
}
