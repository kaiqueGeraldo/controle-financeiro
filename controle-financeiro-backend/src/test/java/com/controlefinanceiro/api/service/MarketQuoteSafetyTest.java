package com.controlefinanceiro.api.service;

import com.controlefinanceiro.api.domain.event.UserFinancialDataChangedEvent;
import com.controlefinanceiro.api.domain.investment.Investment;
import com.controlefinanceiro.api.domain.investment.InvestmentRepository;
import com.controlefinanceiro.api.domain.investment.dto.BrapiResponseDTO;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class MarketQuoteSafetyTest {
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-12T12:00:00Z"), ZoneId.of("America/Sao_Paulo"));
    private final LocalDate day = LocalDate.now(clock);
    private final UUID owner = UUID.randomUUID(), id = UUID.randomUUID();
    private final InvestmentRepository repository = mock(InvestmentRepository.class);
    private final FinancialInventoryGuard guard = mock(FinancialInventoryGuard.class);
    private final ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
    private final MarketPriceWriter writer = new MarketPriceWriter(repository, guard, clock, events);

    private Investment position(BigDecimal units) {
        Investment asset = new Investment();
        asset.setQuantity(units);
        when(repository.findOwnedForAllocation(id, owner)).thenReturn(Optional.of(asset));
        return asset;
    }

    @Test void saleBetweenLookupAndGuardedWriteKeepsPositionClosed() {
        var asset = position(BigDecimal.ZERO);
        writer.update(owner, id, BigDecimal.TEN, day);
        assertThat(asset.getCurrentPrice()).isNull();
        var order = inOrder(guard, repository);
        order.verify(guard).writer(owner);
        order.verify(repository).findOwnedForAllocation(id, owner);
        verifyNoInteractions(events);
    }

    @Test void manualTotalWinsForItsDayEvenWhenSourceIsNamedBrapi() {
        var asset = position(BigDecimal.ONE);
        asset.evaluateTotal(BigDecimal.ONE, day, "BRAPI");
        writer.update(owner, id, BigDecimal.TEN, day);
        assertThat(asset.getValuationAmount()).isEqualByComparingTo("1");
        verifyNoInteractions(events);
    }

    @Test void newerMarketDayUpdatesOnceAndRejectsOlderQuotes() {
        var asset = position(new BigDecimal("2.5"));
        asset.evaluate(BigDecimal.ONE, day.minusDays(1), "USER_DECLARED");
        writer.update(owner, id, BigDecimal.TEN, day);
        writer.update(owner, id, new BigDecimal("10.00"), day);
        writer.update(owner, id, BigDecimal.ONE, day.minusDays(1));
        assertThat(asset.getValuationAmount()).isEqualByComparingTo("25");
        verify(events).publishEvent(new UserFinancialDataChangedEvent(owner, 2026));
        verifyNoMoreInteractions(events);
    }

    @Test void explicitlyForeignCurrencyAndFuturePriceDoNotBecomeReais() {
        var service = new MarketDataService();
        ReflectionTestUtils.setField(service, "clock", clock);
        assertThat(parse(service, "BRL", clock.instant())).isNotNull();
        assertThat(parse(service, "USD", clock.instant())).isNull();
        assertThat(parse(service, "BRL", clock.instant().plusSeconds(1))).isNull();
    }

    private Object parse(MarketDataService service, String currency, Instant time) {
        var quote = new BrapiResponseDTO.StockDTO("ABEV3", BigDecimal.TEN, currency, time.toString());
        return ReflectionTestUtils.invokeMethod(service, "quoteFor", "ABEV3", new BrapiResponseDTO(List.of(quote)));
    }
}
